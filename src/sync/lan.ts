/**
 * Sync between the Windows app and the Android app over the home Wi-Fi, without any server in between.
 *
 * The PC hosts: the Rust side (src-tauri/src/lansync.rs) listens on port 47331 and hands every request
 * to this webview, which answers it. The PC shows a 6-digit code; the other device scans its own /24
 * network for a PC that is waiting, and pairs with the code.
 *
 * Encryption (the traffic is plain HTTP on the local network, and can carry API keys):
 * - The joining device seals a fresh random 256-bit secret with a key derived from the code and
 *   sends it to /pair. The host accepts one device per code, for 10 minutes, and gives up after
 *   5 wrong tries. (Someone recording the network at that moment could still try every code offline.)
 * - Everything after that is sealed with AES-256-GCM under a key derived from that secret.
 *
 * What is sent is the same .zip as a backup (projects with chats and images, providers, settings),
 * in 4 MB pieces. Two directions:
 * - host "send": the PC packs what was chosen there; the other device downloads and imports it.
 * - host "receive": the other device packs what was chosen there and uploads it; the PC imports it.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { fetch as nativeFetch } from '@tauri-apps/plugin-http';
import { exportSelection, restoreAll, type ExportSelection, type RestoreReport } from '../db/backup';
import { isNative, isNativeDesktop, isNativeMac } from '../lib/native';

export const SYNC_PORT = 47331;
const APP_ID = 'alembic-sync';
const CHUNK = 4 * 1024 * 1024;
const CODE_TTL_MS = 10 * 60_000;
const MAX_FAILURES = 5;

/** Sync needs the installed app: the browser can't host, and can't reach plain-HTTP addresses on the network. */
export const canSync = isNative;
export const canHost = isNativeDesktop;

export type HostMode = 'send' | 'receive';

export type SyncPhase = 'idle' | 'packing' | 'waiting' | 'searching' | 'connected' | 'transferring' | 'importing' | 'done' | 'error';

export interface SyncSummary {
  projects: number;
  providers: number;
  settings: boolean;
  keys: boolean;
  bytes: number;
}

export interface SyncState {
  phase: SyncPhase;
  code?: string;
  expiresAt?: number;
  /** the PC's addresses on the network, shown while waiting */
  addresses?: string[];
  peerName?: string;
  progress?: { done: number; total: number };
  summary?: SyncSummary;
  report?: RestoreReport;
  error?: string;
}

type Listener = (s: SyncState) => void;

// ---------------------------------------------------------------------------------------------
// Crypto

const enc = new TextEncoder();
const dec = new TextDecoder();

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  crypto.getRandomValues(out);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** A one-time 6-digit code like `482193`. */
function newCode(): string {
  let code = '';
  while (code.length < 6) {
    const b = randomBytes(1)[0];
    if (b < 250) code += String(b % 10); // rejection sampling keeps every digit equally likely
  }
  return code;
}

export const cleanCode = (code: string) => code.replace(/\D/g, '').slice(0, 6);
export const formatCode = (code: string) => (code.length > 3 ? `${code.slice(0, 3)} ${code.slice(3)}` : code);

async function deriveKey(material: Uint8Array, info: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', material as BufferSource, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('alembic-lan-sync-v1') as BufferSource, info: enc.encode(info) as BufferSource },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

const codeKey = (code: string) => deriveKey(enc.encode(cleanCode(code)), 'pair');
const sessionKey = (secret: Uint8Array) => deriveKey(secret, 'session');

/** 12-byte IV followed by the AES-GCM ciphertext. */
async function sealBytes(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, data as BufferSource));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}

class SealError extends Error {}

async function openBytes(key: CryptoKey, sealed: Uint8Array): Promise<Uint8Array> {
  if (sealed.length < 13) throw new SealError('Message too short');
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.subarray(0, 12) as BufferSource }, key, sealed.subarray(12) as BufferSource),
    );
  } catch {
    throw new SealError('Could not decrypt: wrong code or damaged message');
  }
}

const seal = (key: CryptoKey, value: unknown) => sealBytes(key, enc.encode(JSON.stringify(value)));
const open = async <T>(key: CryptoKey, sealed: Uint8Array): Promise<T> => JSON.parse(dec.decode(await openBytes(key, sealed))) as T;

function deviceName(): string {
  return /Android/i.test(navigator.userAgent) ? 'Android phone' : isNativeMac ? 'Mac' : 'Windows PC';
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---------------------------------------------------------------------------------------------
// Hosting (Windows app)

interface Reply {
  status: number;
  contentType: string;
  body: Uint8Array;
}

const json = (status: number, value: unknown): Reply => ({ status, contentType: 'application/json', body: enc.encode(JSON.stringify(value)) });
const sealed = (body: Uint8Array): Reply => ({ status: 200, contentType: 'application/octet-stream', body });

let unlisten: UnlistenFn | undefined;
let activeHost: SyncHost | undefined;

async function serve(host: SyncHost) {
  activeHost?.cancel();
  activeHost = host;
  if (!unlisten) {
    unlisten = await listen<{ id: number; method: string; path: string; body: string }>('alembic-sync-request', async (event) => {
      const { id, method, path, body } = event.payload;
      let res: Reply;
      try {
        res = activeHost ? await activeHost.handle(method, path, fromBase64(body)) : json(503, { error: 'Sync is not open on the PC.' });
      } catch (e) {
        res = json(500, { error: errorText(e) });
      }
      await invoke('sync_respond', { id, reply: { status: res.status, content_type: res.contentType, body: toBase64(res.body) } });
    });
  }
  await invoke<number>('sync_server_start', { port: SYNC_PORT });
}

async function stopServing(host: SyncHost) {
  if (activeHost !== host) return;
  activeHost = undefined;
  await invoke('sync_server_stop').catch(() => undefined);
}

/** The PC side: shows a code and waits for the other device. */
export class SyncHost {
  private state: SyncState = { phase: 'idle' };
  private closed = false;
  private code = '';
  private failures = 0;
  private key?: CryptoKey;
  private blob?: Blob;
  private chunks: Uint8Array[] = [];
  private received = 0;

  constructor(
    readonly mode: HostMode,
    private listener: Listener,
  ) {}

  private set(patch: Partial<SyncState>) {
    if (this.closed && patch.phase !== 'error') return;
    this.state = { ...this.state, ...patch };
    this.listener(this.state);
  }

  private fail(e: unknown) {
    if (this.closed) return;
    this.set({ phase: 'error', error: errorText(e) });
    this.cancel();
  }

  /** mode "send": pack the chosen data first, then wait. mode "receive": wait right away. */
  async start(sel?: ExportSelection, counts?: { projects: number; providers: number }) {
    try {
      if (this.mode === 'send') {
        if (!sel || !counts) throw new Error('Nothing chosen to send.');
        this.set({ phase: 'packing', progress: { done: 0, total: Math.max(1, counts.projects) } });
        this.blob = await exportSelection(sel, (done, total) => this.set({ progress: { done, total } }));
        if (this.closed) return;
        this.set({ summary: { ...counts, settings: sel.settings, keys: sel.providers && sel.includeKeys, bytes: this.blob.size } });
      }
      await serve(this);
      this.code = newCode();
      this.failures = 0;
      const addresses = await invoke<string[]>('sync_local_addresses').catch(() => []);
      this.set({ phase: 'waiting', code: this.code, expiresAt: Date.now() + CODE_TTL_MS, addresses, progress: undefined });
    } catch (e) {
      this.fail(e);
    }
  }

  cancel() {
    this.closed = true;
    this.chunks = [];
    void stopServing(this);
  }

  async handle(method: string, path: string, body: Uint8Array): Promise<Reply> {
    if (this.closed) return json(410, { error: 'Sync was closed on the PC.' });
    if (method === 'GET' && path === '/hello') {
      return json(200, { app: APP_ID, v: 1, mode: this.mode, name: deviceName(), waiting: this.state.phase === 'waiting' && !this.key });
    }
    if (method !== 'POST') return json(404, { error: 'Not found' });

    if (path === '/pair') {
      if (this.key) return json(409, { error: 'Another device is already connected to this PC.' });
      if (this.state.phase !== 'waiting' || Date.now() > (this.state.expiresAt ?? 0)) return json(410, { error: 'The code on the PC has expired. Start again there.' });
      let req: { secret: string; name: string };
      try {
        req = await open(await codeKey(this.code), body);
      } catch {
        this.failures++;
        if (this.failures >= MAX_FAILURES) {
          setTimeout(() => this.fail(new Error('Too many wrong codes were tried. Start again to get a new code.')), 0);
        }
        return json(403, { error: 'Wrong code.' });
      }
      this.key = await sessionKey(fromBase64(req.secret));
      this.set({ phase: 'connected', peerName: req.name });
      return sealed(await seal(this.key, { ok: true, mode: this.mode, name: deviceName(), summary: this.state.summary }));
    }

    if (!this.key) return json(403, { error: 'Not paired.' });
    const key = this.key;
    // A body that doesn't open with the session key is not from the paired device: drop it.
    const read = async <T>() => open<T>(key, body);

    if (this.mode === 'send') {
      if (path === '/get') {
        const { offset } = await read<{ offset: number }>();
        const blob = this.blob!;
        const piece = new Uint8Array(await blob.slice(offset, offset + CHUNK).arrayBuffer());
        this.set({ phase: 'transferring', progress: { done: Math.min(blob.size, offset + piece.length), total: blob.size } });
        return sealed(await sealBytes(key, piece));
      }
      if (path === '/result') {
        const m = await read<{ report?: RestoreReport; error?: string }>();
        if (m.error) setTimeout(() => this.fail(new Error(`The other device could not import the data: ${m.error}`)), 0);
        else {
          this.set({ phase: 'done', report: m.report });
          setTimeout(() => this.cancel(), 1000);
        }
        return sealed(await seal(key, { ok: true }));
      }
    } else {
      if (path === '/put-start') {
        const { summary } = await read<{ summary: SyncSummary }>();
        this.chunks = [];
        this.received = 0;
        this.set({ phase: 'transferring', summary, progress: { done: 0, total: summary.bytes } });
        return sealed(await seal(key, { ok: true }));
      }
      if (path === '/put') {
        const piece = await openBytes(key, body);
        this.chunks.push(piece);
        this.received += piece.length;
        this.set({ progress: { done: this.received, total: this.state.summary?.bytes ?? this.received } });
        return sealed(await seal(key, { ok: true, received: this.received }));
      }
      if (path === '/put-end') {
        this.set({ phase: 'importing' });
        const blob = new Blob(this.chunks as BlobPart[], { type: 'application/zip' });
        this.chunks = [];
        try {
          const report = await restoreAll(blob, { replaceNewer: true });
          this.set({ phase: 'done', report });
          setTimeout(() => this.cancel(), 1000);
          return sealed(await seal(key, { report }));
        } catch (e) {
          setTimeout(() => this.fail(e), 0);
          return sealed(await seal(key, { error: errorText(e) }));
        }
      }
    }
    return json(404, { error: 'Not found' });
  }
}

// ---------------------------------------------------------------------------------------------
// Joining (phone, or another PC)

interface Hello {
  app: string;
  mode: HostMode;
  name: string;
  waiting: boolean;
}

async function post(address: string, path: string, body: Uint8Array, timeoutMs = 120_000): Promise<Uint8Array> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await nativeFetch(`http://${address}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: body as BodyInit,
      signal: ctrl.signal,
    });
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!r.ok) {
      let msg = `The PC answered with HTTP ${r.status}.`;
      try {
        msg = (JSON.parse(dec.decode(bytes)) as { error?: string }).error || msg;
      } catch {
        /* keep */
      }
      throw Object.assign(new Error(msg), { status: r.status });
    }
    return bytes;
  } catch (e) {
    if ((e as { status?: number }).status) throw e;
    throw new Error(`Lost the connection to the PC (${address}). Are both devices still on the same Wi-Fi?`);
  } finally {
    clearTimeout(t);
  }
}

async function hello(address: string, timeoutMs: number): Promise<Hello | undefined> {
  try {
    const r = await nativeFetch(`http://${address}/hello`, { connectTimeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs + 500) });
    if (!r.ok) return undefined;
    const h = (await r.json()) as Hello;
    return h.app === APP_ID ? h : undefined;
  } catch {
    return undefined;
  }
}

/** Addresses on this device's own network(s) that answer as a waiting Alembic PC in the wanted mode. */
async function findHosts(mode: HostMode, isCancelled: () => boolean): Promise<string[]> {
  const own = await invoke<string[]>('sync_local_addresses').catch(() => [] as string[]);
  if (!own.length) throw new Error('This device does not seem to be on a network. Connect it to the same Wi-Fi as the PC.');
  const prefixes = [...new Set(own.map((ip) => ip.split('.').slice(0, 3).join('.')))];
  const targets = prefixes.flatMap((p) => Array.from({ length: 254 }, (_, i) => `${p}.${i + 1}`)).filter((ip) => !own.includes(ip));
  const found: string[] = [];
  const BATCH = 48;
  for (let i = 0; i < targets.length && !isCancelled(); i += BATCH) {
    await Promise.all(
      targets.slice(i, i + BATCH).map(async (ip) => {
        const address = `${ip}:${SYNC_PORT}`;
        const h = await hello(address, 1500);
        if (h && h.waiting && h.mode === mode) found.push(address);
      }),
    );
  }
  return found;
}

/** The device that enters the code. `hostMode` is what the PC is doing: "send" = this device receives. */
export class SyncJoiner {
  private state: SyncState = { phase: 'idle' };
  private closed = false;

  constructor(
    readonly hostMode: HostMode,
    private listener: Listener,
  ) {}

  private set(patch: Partial<SyncState>) {
    if (this.closed && patch.phase !== 'error') return;
    this.state = { ...this.state, ...patch };
    this.listener(this.state);
  }

  private fail(e: unknown) {
    if (this.closed) return;
    this.set({ phase: 'error', error: errorText(e) });
    this.closed = true;
  }

  cancel() {
    this.closed = true;
  }

  /** Finds the PC (or uses the typed address), pairs, then transfers. `sel` is needed when this device sends. */
  async run(code: string, address?: string, sel?: ExportSelection, counts?: { projects: number; providers: number }) {
    try {
      this.set({ phase: 'searching', code });
      const wanted = address?.trim() ? [address.trim().includes(':') ? address.trim() : `${address.trim()}:${SYNC_PORT}`] : undefined;
      const candidates = wanted ?? (await findHosts(this.hostMode, () => this.closed));
      if (this.closed) return;
      if (!candidates.length) {
        throw new Error(
          this.hostMode === 'send'
            ? 'No PC found that is sending. On the PC open Sync → Send and create a code, and check that both devices are on the same Wi-Fi.'
            : 'No PC found that is waiting to receive. On the PC open Sync → Receive → Show a code, and check that both devices are on the same Wi-Fi.',
        );
      }
      const paired = await this.pair(candidates, code);
      if (this.closed) return;
      if (this.hostMode === 'send') await this.download(paired);
      else await this.upload(paired, sel, counts);
    } catch (e) {
      this.fail(e);
    }
  }

  private async pair(candidates: string[], code: string) {
    const secret = randomBytes(32);
    const body = await seal(await codeKey(code), { secret: toBase64(secret), name: deviceName() });
    const key = await sessionKey(secret);
    let lastError: unknown;
    for (const address of candidates) {
      try {
        const res = await open<{ ok: boolean; name: string; summary?: SyncSummary }>(key, await post(address, '/pair', body, 15_000));
        this.set({ phase: 'connected', peerName: res.name, summary: res.summary });
        return { address, key, summary: res.summary };
      } catch (e) {
        lastError = e;
      }
    }
    throw candidates.length === 1 ? lastError : new Error('None of the PCs found accepted this code. Check the code on the PC.');
  }

  private async download({ address, key, summary }: { address: string; key: CryptoKey; summary?: SyncSummary }) {
    if (!summary) throw new Error('The PC did not say what it is sending.');
    const parts: Uint8Array[] = [];
    let done = 0;
    this.set({ phase: 'transferring', progress: { done: 0, total: summary.bytes } });
    while (done < summary.bytes) {
      if (this.closed) return;
      const piece = await openBytes(key, await post(address, '/get', await seal(key, { offset: done })));
      if (!piece.length) throw new Error('The PC stopped sending before the end.');
      parts.push(piece);
      done += piece.length;
      this.set({ progress: { done, total: summary.bytes } });
    }
    this.set({ phase: 'importing' });
    let report: RestoreReport;
    try {
      report = await restoreAll(new Blob(parts as BlobPart[], { type: 'application/zip' }), { replaceNewer: true });
    } catch (e) {
      await post(address, '/result', await seal(key, { error: errorText(e) })).catch(() => undefined);
      throw e;
    }
    await post(address, '/result', await seal(key, { report })).catch(() => undefined);
    this.set({ phase: 'done', report });
  }

  private async upload(
    { address, key }: { address: string; key: CryptoKey },
    sel?: ExportSelection,
    counts?: { projects: number; providers: number },
  ) {
    if (!sel || !counts) throw new Error('Nothing chosen to send.');
    this.set({ phase: 'packing', progress: { done: 0, total: Math.max(1, counts.projects) } });
    const blob = await exportSelection(sel, (done, total) => this.set({ progress: { done, total } }));
    const summary: SyncSummary = { ...counts, settings: sel.settings, keys: sel.providers && sel.includeKeys, bytes: blob.size };
    this.set({ phase: 'transferring', summary, progress: { done: 0, total: blob.size } });
    await post(address, '/put-start', await seal(key, { summary }));
    for (let off = 0; off < blob.size; off += CHUNK) {
      if (this.closed) return;
      const piece = new Uint8Array(await blob.slice(off, off + CHUNK).arrayBuffer());
      await post(address, '/put', await sealBytes(key, piece));
      this.set({ progress: { done: Math.min(blob.size, off + CHUNK), total: blob.size } });
    }
    this.set({ phase: 'importing' });
    const res = await open<{ report?: RestoreReport; error?: string }>(key, await post(address, '/put-end', await seal(key, {}), 600_000));
    if (res.error) throw new Error(`The PC could not import the data: ${res.error}`);
    this.set({ phase: 'done', report: res.report });
  }
}
