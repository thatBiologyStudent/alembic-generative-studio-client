import { Channel, invoke } from '@tauri-apps/api/core';
import { setAcpHost, type AcpPipe } from '../providers/llm/acp/transport';
import { isNativeDesktop } from './native';

type AcpEvent = { kind: 'line'; line: string } | { kind: 'exit'; code: number | null; stderr: string };

/** Desktop app: ACP agents run as child processes of the app (src-tauri/src/acp.rs) instead of through start.bat. */
export function registerNativeAcp() {
  if (!isNativeDesktop) return;
  // agents started before a reload of this page can no longer be reached
  void invoke('acp_kill_all').catch(() => {});
  setAcpHost({
    available: async () => true,
    async spawn(command, env): Promise<AcpPipe> {
      const lineCbs: ((l: string) => void)[] = [];
      const exitCbs: ((i: { code: number | null; stderr: string }) => void)[] = [];
      // events can arrive before the caller subscribes (e.g. the command does not exist): keep them
      const early: string[] = [];
      let exited: { code: number | null; stderr: string } | undefined;
      const channel = new Channel<AcpEvent>();
      channel.onmessage = (e) => {
        if (e.kind === 'line') {
          if (lineCbs.length) lineCbs.forEach((cb) => cb(e.line));
          else early.push(e.line);
        } else if (!exited) {
          exited = { code: e.code, stderr: e.stderr };
          exitCbs.forEach((cb) => cb(exited!));
        }
      };
      const { id, cwd } = await invoke<{ id: string; cwd: string }>('acp_spawn', { command, env, onEvent: channel });
      return {
        cwd,
        send: (line) => invoke('acp_send', { id, line }),
        onLine(cb) {
          lineCbs.push(cb);
          early.splice(0).forEach(cb);
        },
        onExit(cb) {
          exitCbs.push(cb);
          if (exited) cb(exited);
        },
        close() {
          void invoke('acp_kill', { id }).catch(() => {});
          if (!exited) {
            exited = { code: null, stderr: '' };
            exitCbs.forEach((cb) => cb(exited!));
          }
        },
      };
    },
  });
}
