import { canvasToBlob } from './image';

export interface AnimWebpOptions {
  /** frames per second taken from the video */
  fps: number;
  /** longest edge of the output in px (never upscaled) */
  maxEdge: number;
  /** WebP quality 0-1 per frame */
  quality: number;
  /** stop after this many seconds of video (default: all of it) */
  maxSeconds?: number;
  /** play forward then backward, so a clip that doesn't end on its first frame still loops without a jump */
  pingPong?: boolean;
  /** keep only this part of each frame (fractions of the video's width / height), e.g. the image area of a padded upload */
  crop?: { x: number; y: number; w: number; h: number };
  signal?: AbortSignal;
  onProgress?: (p: number) => void;
}

/**
 * Turns a video into a looping animated WebP: frames are captured by seeking a hidden <video>, each saved as a WebP still
 * by the browser, then packed into an animated WebP container (browsers can't encode animated WebP themselves).
 */
export async function videoToAnimatedWebp(video: Blob, o: AnimWebpOptions): Promise<{ blob: Blob; width: number; height: number; frames: number; videoWidth: number; videoHeight: number }> {
  const url = URL.createObjectURL(video);
  const el = document.createElement('video');
  el.muted = true;
  el.playsInline = true;
  el.preload = 'auto';
  el.src = url;
  try {
    await new Promise<void>((res, rej) => {
      el.onloadeddata = () => res();
      el.onerror = () => rej(new Error('This browser cannot read the video file.'));
    });
    const dur = Math.min(Number.isFinite(el.duration) ? el.duration : 0, o.maxSeconds ?? Infinity);
    if (!dur || !el.videoWidth) throw new Error('The video has no frames.');
    // source rect in video pixels (the whole frame, or the crop)
    const c = o.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const sx = Math.round(c.x * el.videoWidth);
    const sy = Math.round(c.y * el.videoHeight);
    const sw = Math.max(1, Math.round(c.w * el.videoWidth));
    const sh = Math.max(1, Math.round(c.h * el.videoHeight));
    const scale = Math.min(1, o.maxEdge / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';

    const count = Math.max(1, Math.round(dur * o.fps));
    const frames: Uint8Array[] = [];
    for (let i = 0; i < count; i++) {
      if (o.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      // the middle of each frame's time slot, so the last frame never sits past the end
      await seek(el, Math.min(dur - 0.001, (i + 0.5) / o.fps));
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(el, sx, sy, sw, sh, 0, 0, w, h);
      const still = await canvasToBlob(canvas, 'image/webp', o.quality);
      if (still.type !== 'image/webp') throw new Error('This browser cannot save WebP images (use Chrome, Edge or Firefox).');
      frames.push(new Uint8Array(await still.arrayBuffer()));
      o.onProgress?.((i + 1) / count);
    }
    // ping-pong: the way back skips both ends, so no frame is shown twice in a row
    const all = o.pingPong && frames.length > 2 ? [...frames, ...frames.slice(1, -1).reverse()] : frames;
    return { blob: muxAnimatedWebp(all, w, h, 1000 / o.fps), width: w, height: h, frames: all.length, videoWidth: el.videoWidth, videoHeight: el.videoHeight };
  } finally {
    el.removeAttribute('src');
    el.load();
    URL.revokeObjectURL(url);
  }
}

function seek(el: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((res, rej) => {
    const done = () => {
      el.removeEventListener('seeked', done);
      el.removeEventListener('error', fail);
      res();
    };
    const fail = () => rej(new Error('Could not read a frame of the video.'));
    el.addEventListener('seeked', done);
    el.addEventListener('error', fail);
    el.currentTime = t;
  });
}

/** The image chunks of a still WebP (ALPH + VP8, or VP8L), without the RIFF header and VP8X; plus whether it has alpha. */
function imageChunks(webp: Uint8Array): { data: Uint8Array; alpha: boolean } {
  const dv = new DataView(webp.buffer, webp.byteOffset, webp.byteLength);
  const tag = (o: number) => String.fromCharCode(webp[o], webp[o + 1], webp[o + 2], webp[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') throw new Error('Not a WebP frame');
  const parts: Uint8Array[] = [];
  let alpha = false;
  for (let o = 12; o + 8 <= webp.length; ) {
    const id = tag(o);
    const size = dv.getUint32(o + 4, true);
    const end = o + 8 + size + (size & 1);
    if (id === 'ALPH' || id === 'VP8 ' || id === 'VP8L') parts.push(webp.subarray(o, Math.min(end, webp.length)));
    if (id === 'ALPH') alpha = true;
    if (id === 'VP8L') alpha = alpha || ((webp[o + 8 + 4] >> 4) & 1) === 1; // VP8L header: alpha_is_used bit
    o = end;
  }
  return { data: concat(parts), alpha };
}

/** Packs WebP stills (all w × h) into one looping animated WebP; frameMs may be fractional (rounding is spread out). */
export function muxAnimatedWebp(stills: Uint8Array[], w: number, h: number, frameMs: number): Blob {
  const frames = stills.map(imageChunks);
  const alpha = frames.some((f) => f.alpha);
  const chunk = (id: string, payload: Uint8Array) => {
    const out = new Uint8Array(8 + payload.length + (payload.length & 1));
    for (let i = 0; i < 4; i++) out[i] = id.charCodeAt(i);
    new DataView(out.buffer).setUint32(4, payload.length, true);
    out.set(payload, 8);
    return out;
  };
  const u24 = (a: Uint8Array, o: number, v: number) => {
    a[o] = v & 0xff;
    a[o + 1] = (v >> 8) & 0xff;
    a[o + 2] = (v >> 16) & 0xff;
  };
  const vp8x = new Uint8Array(10);
  vp8x[0] = 0x02 | (alpha ? 0x10 : 0); // animation (+ alpha)
  u24(vp8x, 4, w - 1);
  u24(vp8x, 7, h - 1);
  const anim = new Uint8Array(6); // background colour 0 (transparent), loop count 0 = forever
  const parts: Uint8Array[] = [chunk('VP8X', vp8x), chunk('ANIM', anim)];
  let t = 0;
  for (const f of frames) {
    const next = t + frameMs;
    const ms = Math.max(1, Math.round(next) - Math.round(t));
    t = next;
    const head = new Uint8Array(16); // x/2, y/2 = 0
    u24(head, 6, w - 1);
    u24(head, 9, h - 1);
    u24(head, 12, ms);
    head[15] = 0x02; // no blending: each frame replaces the canvas (keeps transparent areas clean)
    parts.push(chunk('ANMF', concat([head, f.data])));
  }
  const body = concat(parts);
  const riff = new Uint8Array(12);
  riff.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  new DataView(riff.buffer).setUint32(4, 4 + body.length, true);
  riff.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  return new Blob([riff, body], { type: 'image/webp' });
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
