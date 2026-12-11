import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * ACP bridge for the local server (start.bat): starts an ACP agent (Gemini CLI, Mistral Vibe, Codex, …) as a child
 * process and pipes its stdin/stdout to the page. The page speaks the protocol itself (src/providers/llm/acp); this only
 * moves lines. Only the app's own page can start a process (same Origin and Host, custom header); every process gets a
 * random token, and closing the page's stream stops the process.
 */

interface Agent {
  child: ChildProcess;
  token: string;
  /** the page's open event stream; lines arriving before it connects are buffered */
  out?: ServerResponse;
  pending: string[];
  stderr: string[];
  exited?: { code: number | null };
}

const agents = new Map<string, Agent>();
let workspace: string | undefined;

/** An empty folder the agents run in, so a coding agent finds nothing to read or change. */
function cwd(): string {
  if (!workspace) {
    workspace = join(tmpdir(), 'alembic-acp-workspace');
    mkdirSync(workspace, { recursive: true });
  }
  return workspace;
}

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** The request comes from this server's own page (blocks other websites and DNS rebinding). */
function sameOrigin(req: IncomingMessage): boolean {
  const host = req.headers.host ?? '';
  if (!LOCAL_HOST.test(host)) return false;
  if (req.headers['x-alembic-acp'] !== '1') return false;
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

function kill(id: string) {
  const a = agents.get(id);
  if (!a) return;
  agents.delete(id);
  a.out?.end();
  if (a.exited || !a.child.pid) return;
  // the agent runs through a shell (npx, .cmd files): stop the whole process tree
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(a.child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  else a.child.kill('SIGTERM');
}

function send(a: Agent, event: string, data: string) {
  const msg = `${event === 'message' ? '' : `event: ${event}\n`}data: ${data}\n\n`;
  if (a.out) a.out.write(msg);
  else a.pending.push(msg);
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

/** Handles /api/acp/*; returns false for other paths. */
export async function handleAcp(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const m = url.pathname.match(/\/api\/acp\/(health|spawn|stream|send|kill)$/);
  if (!m) return false;
  const action = m[1];

  if (action === 'health') {
    res.setHeader('cache-control', 'no-store');
    res.end('ok');
    return true;
  }

  if (action === 'spawn') {
    if (req.method !== 'POST' || !sameOrigin(req)) return json(res, 403, { error: 'Not allowed' }), true;
    let body: { command?: string; env?: Record<string, string> };
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return json(res, 400, { error: 'Bad request' }), true;
    }
    const command = (body.command ?? '').trim();
    if (!command) return json(res, 400, { error: 'No command' }), true;
    const env: Record<string, string> = { ...(process.env as Record<string, string>) };
    for (const [k, v] of Object.entries(body.env ?? {})) if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && typeof v === 'string') env[k] = v;
    const dir = cwd();
    const child = spawn(command, [], { cwd: dir, env, shell: true, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const id = randomBytes(8).toString('hex');
    const a: Agent = { child, token: randomBytes(24).toString('hex'), pending: [], stderr: [] };
    agents.set(id, a);
    let buf = '';
    child.stdout!.setEncoding('utf8');
    child.stdout!.on('data', (chunk: string) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) send(a, 'message', line);
      }
    });
    child.stderr!.setEncoding('utf8');
    child.stderr!.on('data', (chunk: string) => {
      for (const line of chunk.split(/\r?\n/)) {
        if (!line.trim()) continue;
        a.stderr.push(line);
        if (a.stderr.length > 40) a.stderr.shift();
        send(a, 'stderr', JSON.stringify(line));
      }
    });
    const done = (code: number | null) => {
      if (a.exited) return;
      a.exited = { code };
      send(a, 'exit', JSON.stringify({ code, stderr: a.stderr.slice(-12).join('\n') }));
      a.out?.end();
    };
    child.on('exit', (code) => done(code));
    child.on('error', (e) => {
      a.stderr.push(e.message);
      done(-1);
    });
    json(res, 200, { id, token: a.token, cwd: dir });
    return true;
  }

  const id = url.searchParams.get('id') ?? '';
  const a = agents.get(id);
  if (!a || url.searchParams.get('token') !== a.token) return json(res, 404, { error: 'This agent is no longer running.' }), true;

  if (action === 'stream') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    a.out = res;
    for (const msg of a.pending.splice(0)) res.write(msg);
    if (a.exited) res.end();
    // the page went away: stop its agent
    req.on('close', () => kill(id));
    return true;
  }

  if (req.method !== 'POST' || !sameOrigin(req)) return json(res, 403, { error: 'Not allowed' }), true;

  if (action === 'send') {
    const text = await readBody(req);
    if (a.exited || !a.child.stdin?.writable) return json(res, 410, { error: 'The agent has stopped.' }), true;
    a.child.stdin.write(text.endsWith('\n') ? text : text + '\n');
    return json(res, 200, { ok: true }), true;
  }

  kill(id);
  json(res, 200, { ok: true });
  return true;
}
