import { spawnAcp, type AcpPipe } from './transport';

/**
 * A minimal Agent Client Protocol (ACP v1) client: JSON-RPC 2.0 over the agent's stdin/stdout.
 * Alembic uses agents as plain text models: it offers no file system, terminal or MCP servers, and refuses every
 * permission request, so a coding agent cannot touch anything on the computer through Alembic.
 */

export interface AcpModel {
  id: string;
  name: string;
}

interface SessionInfo {
  sessionId: string;
  models: AcpModel[];
  currentModel?: string;
  /** how to switch models: the stable config option, or the older unstable session/set_model */
  modelVia?: { kind: 'config'; configId: string } | { kind: 'set_model' };
}

type UpdateListener = (update: any) => void;

class RpcError extends Error {
  constructor(
    message: string,
    public code: number,
    public data?: unknown,
  ) {
    super(message);
  }
}

export class AcpAgent {
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private listeners = new Map<string, UpdateListener>();
  private exitError?: Error;
  private init?: Promise<any>;
  private authenticated = false;

  constructor(
    private pipe: AcpPipe,
    private label: string,
  ) {
    pipe.onLine((line) => this.onLine(line));
    pipe.onExit(({ code, stderr }) => {
      const tail = stderr.trim().split('\n').slice(-6).join('\n');
      this.exitError = new Error(
        `${label} stopped${code !== null && code !== undefined ? ` (exit code ${code})` : ''}.` +
          (tail ? ` ${tail}` : ' Is it installed, and does the command in the provider settings start it?'),
      );
      for (const p of this.pending.values()) p.reject(this.exitError);
      this.pending.clear();
    });
  }

  get alive() {
    return !this.exitError;
  }

  close() {
    this.pipe.close();
  }

  private onLine(line: string) {
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      return; // agents sometimes print logs to stdout
    }
    if (msg.id !== undefined && msg.method === undefined) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new RpcError(msg.error.message || 'Agent error', msg.error.code, msg.error.data));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method && msg.id !== undefined) return void this.answer(msg);
    if (msg.method === 'session/update') this.listeners.get(msg.params?.sessionId)?.(msg.params?.update);
  }

  /** Requests from the agent: refuse permissions, and say no to file system / terminal (never offered). */
  private answer(msg: any) {
    const reply = (body: object) => void this.pipe.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, ...body })).catch(() => {});
    if (msg.method === 'session/request_permission') {
      const options: any[] = msg.params?.options ?? [];
      const reject = options.find((o) => /^reject/.test(o.kind ?? '')) ?? options.find((o) => /reject|deny|no/i.test(`${o.optionId} ${o.name}`));
      return reply({ result: { outcome: reject ? { outcome: 'selected', optionId: reject.optionId } : { outcome: 'cancelled' } } });
    }
    reply({ error: { code: -32601, message: `Alembic does not offer ${msg.method}` } });
  }

  request<T = any>(method: string, params: object): Promise<T> {
    if (this.exitError) return Promise.reject(this.exitError);
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.pipe.send(JSON.stringify({ jsonrpc: '2.0', id, method, params })).catch((e) => {
        this.pending.delete(id);
        reject(e);
      });
    });
  }

  notify(method: string, params: object) {
    void this.pipe.send(JSON.stringify({ jsonrpc: '2.0', method, params })).catch(() => {});
  }

  /** initialize, once per process */
  initialize(): Promise<any> {
    this.init ??= this.request('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: 'alembic-generative-studio', title: 'Alembic Generative Studio', version: '1.0.0' },
    });
    return this.init;
  }

  async promptCaps(): Promise<{ image?: boolean }> {
    return (await this.initialize())?.agentCapabilities?.promptCapabilities ?? {};
  }

  /** session/new; signs in through the agent's own flow when it asks for it (agent-type auth methods only). */
  async newSession(): Promise<SessionInfo> {
    const init = await this.initialize();
    const params = { cwd: this.pipe.cwd, mcpServers: [] };
    let r: any;
    try {
      r = await this.request('session/new', params);
    } catch (e) {
      if (!(e instanceof RpcError) || e.code !== -32000 || this.authenticated) throw e;
      const methods: any[] = init?.authMethods ?? [];
      const method = methods.find((m) => !m.type || m.type === 'agent');
      if (!method)
        throw new Error(
          `${this.label} needs you to sign in first. Run it once in a terminal and log in` +
            (methods.length ? ` (${methods.map((m) => m.name || m.id).join(' / ')})` : '') +
            ', then try again.',
        );
      await this.request('authenticate', { methodId: method.id });
      this.authenticated = true;
      r = await this.request('session/new', params);
    }
    return { sessionId: r.sessionId, ...readModels(r) };
  }

  /** Pick the model for a session (no-op when it is already active or unknown). */
  async setModel(s: SessionInfo, model: string) {
    if (!model || model === 'default' || model === s.currentModel || !s.modelVia) return;
    if (!s.models.some((m) => m.id === model)) return;
    if (s.modelVia.kind === 'config') await this.request('session/set_config_option', { sessionId: s.sessionId, configId: s.modelVia.configId, value: model });
    else await this.request('session/set_model', { sessionId: s.sessionId, modelId: model });
    s.currentModel = model;
  }

  listen(sessionId: string, cb: UpdateListener) {
    this.listeners.set(sessionId, cb);
  }

  async closeSession(sessionId: string) {
    this.listeners.delete(sessionId);
    const caps = (await this.initialize())?.agentCapabilities?.sessionCapabilities;
    if (caps?.close) await this.request('session/close', { sessionId }).catch(() => {});
  }
}

function readModels(r: any): Omit<SessionInfo, 'sessionId'> {
  // stable: a config option of category "model"
  const opt = (r?.configOptions ?? []).find((o: any) => o.category === 'model' || o.id === 'model');
  if (opt) {
    const flat: any[] = [];
    for (const o of opt.options ?? []) {
      if (Array.isArray(o.options)) flat.push(...o.options);
      else flat.push(o);
    }
    return {
      models: flat.map((o) => ({ id: String(o.value), name: String(o.name ?? o.value) })),
      currentModel: opt.currentValue,
      modelVia: { kind: 'config', configId: opt.id },
    };
  }
  // older agents: the unstable "models" field and session/set_model
  const m = r?.models;
  if (m?.availableModels?.length)
    return {
      models: m.availableModels.map((x: any) => ({ id: String(x.modelId), name: String(x.name ?? x.modelId) })),
      currentModel: m.currentModelId,
      modelVia: { kind: 'set_model' },
    };
  return { models: [] };
}

// ---------- one running agent per command ----------

const pool = new Map<string, Promise<AcpAgent>>();

/** The running agent for this command line and environment, started on first use and restarted if it stopped. */
export async function getAgent(command: string, env: Record<string, string>, label: string): Promise<AcpAgent> {
  const key = JSON.stringify([command, env]);
  const existing = pool.get(key);
  if (existing) {
    const a = await existing.catch(() => undefined);
    if (a?.alive) return a;
    pool.delete(key);
  }
  const p = spawnAcp(command, env).then((pipe) => new AcpAgent(pipe, label));
  pool.set(key, p);
  p.catch(() => pool.delete(key));
  return p;
}

/** Stop the agents started for a provider (its settings changed or it was removed). */
export function stopAgents() {
  for (const p of pool.values()) void p.then((a) => a.close()).catch(() => {});
  pool.clear();
}
