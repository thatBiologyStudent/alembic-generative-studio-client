import { invoke } from '@tauri-apps/api/core';

/**
 * Desktop app only: the Flow / Bing Sidecar extensions can't run inside the app's WebView, so their page bridges
 * run on the relay page (http://127.0.0.1:5178, served by the app) in the user's browser. Requests go to the relay over
 * a WebSocket; whatever the relay sends back is posted into this window, where the sidecar clients already listen.
 */

interface RelayInfo {
  page: string;
  socket: string;
  error?: string | null;
}

export class RelayError extends Error {
  constructor(
    public code: 'NO_RELAY' | 'RELAY_DOWN',
    message: string,
  ) {
    super(message);
    this.name = 'RelayError';
  }
}

let info: Promise<RelayInfo> | undefined;
let socket: Promise<WebSocket> | undefined;
let relays = -1;
let statusWaiters: (() => void)[] = [];

export const relayInfo = () => (info ??= invoke<RelayInfo>('sidecar_relay'));
export const openRelayPage = () => invoke('open_relay_page');
export const RELAY_PAGE = 'http://127.0.0.1:5178/';

const noRelayMsg = (name: string) =>
  `The desktop app reaches ${name} through its relay page. Open ${RELAY_PAGE} in the browser that has the extension (button below) and keep that tab open.`;

function connect(): Promise<WebSocket> {
  return (socket ??= relayInfo().then(
    (i) =>
      new Promise<WebSocket>((resolve, reject) => {
        if (i.error) return reject(new RelayError('RELAY_DOWN', `The sidecar relay is not running: ${i.error}`));
        const ws = new WebSocket(i.socket);
        ws.onopen = () => resolve(ws);
        ws.onerror = () => reject(new RelayError('RELAY_DOWN', 'Could not reach the sidecar relay in the app. Restart the app.'));
        ws.onclose = () => {
          socket = undefined;
          relays = -1;
        };
        ws.onmessage = (e) => {
          let d: any;
          try {
            d = JSON.parse(String(e.data));
          } catch {
            return;
          }
          if (d?.__relay === 'status') {
            relays = Number(d.relays) || 0;
            statusWaiters.splice(0).forEach((f) => f());
            return;
          }
          // a bridge response / event: hand it to the sidecar clients' listeners
          window.postMessage(d, window.location.origin);
        };
      }),
  ));
}

/** Sends a sidecar bridge request through the relay; rejects with RelayError when no relay page is open. */
export async function relaySend(message: object, name: string): Promise<void> {
  let ws: WebSocket;
  try {
    ws = await connect();
  } catch (e) {
    socket = undefined;
    throw e;
  }
  // the hub reports the open relay pages right after connecting
  if (relays < 0) await new Promise<void>((res) => {
    statusWaiters.push(res);
    setTimeout(res, 1000);
  });
  if (relays <= 0) throw new RelayError('NO_RELAY', noRelayMsg(name));
  ws.send(JSON.stringify(message));
}

/** The relay page is open but the extension didn't answer there. */
export const relayNoExtensionMsg = (name: string) =>
  `The relay page is open, but ${name} didn't answer on it. Install or enable the ${name} extension in that browser, then reload the relay tab (${RELAY_PAGE}).`;
