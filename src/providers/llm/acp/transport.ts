import { BASE } from '../../../lib/base';

/**
 * A running ACP agent process: newline-delimited JSON-RPC in and out. The local server (start.bat) runs it; the desktop
 * app registers its own runner with setAcpHost. The hosted website has no way to start programs.
 */
export interface AcpPipe {
  /** the folder the agent runs in (absolute path, sent as the session's cwd) */
  cwd: string;
  send(line: string): Promise<void>;
  /** called for every JSON line from the agent */
  onLine(cb: (line: string) => void): void;
  /** called once when the process ends; stderr = its last error output */
  onExit(cb: (info: { code: number | null; stderr: string }) => void): void;
  close(): void;
}

/** Starts agents in a different way than the local server (the desktop app runs them natively). */
export interface AcpHost {
  available(): Promise<boolean>;
  spawn(command: string, env: Record<string, string>): Promise<AcpPipe>;
}

let host: AcpHost | undefined;
export function setAcpHost(h: AcpHost) {
  host = h;
  available = undefined;
}

const API = `${BASE}api/acp`;
let available: Promise<boolean> | undefined;

/** Can this copy of the app start ACP agents? (start.bat and the desktop app: yes; the hosted site: no) */
export function acpAvailable(): Promise<boolean> {
  if (host) return (available ??= host.available());
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  available ??= local
    ? fetch(`${API}/health`)
        .then(async (r) => r.ok && (await r.text()) === 'ok')
        .catch(() => false)
    : Promise.resolve(false);
  return available;
}

export const ACP_UNAVAILABLE =
  'ACP agents run as programs on your computer, so they only work in the local version (start.bat) and the Windows app, not on the website.';

const headers = { 'content-type': 'application/json', 'x-alembic-acp': '1' };

export async function spawnAcp(command: string, env: Record<string, string>): Promise<AcpPipe> {
  if (!(await acpAvailable())) throw new Error(ACP_UNAVAILABLE);
  if (host) return host.spawn(command, env);
  const r = await fetch(`${API}/spawn`, { method: 'POST', headers, body: JSON.stringify({ command, env }) });
  if (!r.ok) throw new Error(`Could not start the agent: ${(await r.text()) || r.status}`);
  const { id, token, cwd } = (await r.json()) as { id: string; token: string; cwd: string };
  const q = `id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`;
  const lineCbs: ((l: string) => void)[] = [];
  const exitCbs: ((i: { code: number | null; stderr: string }) => void)[] = [];
  const es = new EventSource(`${API}/stream?${q}`);
  let ended = false;
  const end = (info: { code: number | null; stderr: string }) => {
    if (ended) return;
    ended = true;
    es.close();
    for (const cb of exitCbs) cb(info);
  };
  es.onmessage = (e) => lineCbs.forEach((cb) => cb(e.data));
  es.addEventListener('exit', (e) => end(JSON.parse((e as MessageEvent).data)));
  // the server closes the stream when the agent exits; a dropped stream (server stopped) ends it too
  es.onerror = () => {
    if (es.readyState === EventSource.CLOSED || es.readyState === EventSource.CONNECTING) end({ code: null, stderr: 'The connection to the local server was lost.' });
  };
  return {
    cwd,
    async send(line) {
      const s = await fetch(`${API}/send?${q}`, { method: 'POST', headers, body: line });
      if (!s.ok) throw new Error('The agent has stopped.');
    },
    onLine: (cb) => void lineCbs.push(cb),
    onExit: (cb) => void exitCbs.push(cb),
    close() {
      if (ended) return;
      void fetch(`${API}/kill?${q}`, { method: 'POST', headers }).catch(() => {});
      end({ code: null, stderr: '' });
    },
  };
}
