import type { Connection } from '../../db/schema';
import { SogniImageBackend, h3VideoSize } from '../image/sogni';
import { NanoGptVideo } from './nanogpt';
import { OpenRouterVideo } from './openrouter';
import type { AnimateOptions, VideoBackend, VideoModel } from './types';

/** Sogni image-to-video models (open models, covered by the Unlimited plan). All of them take a first and a last frame. */
const SOGNI_MODELS: VideoModel[] = [
  { id: 'ltx25', name: 'LTX 2.5', loop: 'frames', minDuration: 2, maxDuration: 20, resolution: '480p', note: 'Sogni default' },
  { id: 'ltx23', name: 'LTX 2.3', loop: 'frames', minDuration: 2, maxDuration: 20, resolution: '480p', note: 'Unlimited' },
  { id: 'wan22', name: 'WAN 2.2', loop: 'frames', minDuration: 2, maxDuration: 10, resolution: '480p', note: 'Unlimited, up to 10 s' },
  { id: 'minimax-h3-fasth3-i2v-turbo', name: 'MiniMax H3 Turbo', loop: 'frames', minDuration: 5, maxDuration: 15, resolution: '768p', exactSize: h3VideoSize, note: 'Unlimited, at least ~5 s' },
];

class SogniVideo implements VideoBackend {
  constructor(private conn: Connection) {}
  async listModels() {
    return SOGNI_MODELS;
  }
  animate(image: Blob, o: AnimateOptions) {
    return new SogniImageBackend(this.conn).animate(image, {
      prompt: o.prompt,
      videoModel: o.model.id,
      duration: Math.max(o.model.minDuration ?? 2, Math.min(o.model.maxDuration ?? 20, o.duration)),
      loop: o.loop,
      width: o.width,
      height: o.height,
      signal: o.signal,
      onProgress: o.onProgress,
      onDetails: o.onDetails,
      onCrop: o.onCrop,
    });
  }
}

/** The video backend of a connection, or undefined when it has none (yet). */
export function videoBackendFor(conn: Connection): VideoBackend | undefined {
  if (conn.imageApi === 'sogni') return new SogniVideo(conn);
  if (!conn.apiKey) return undefined;
  if (conn.preset === 'openrouter') return new OpenRouterVideo(conn);
  if (conn.preset === 'nanogpt') return new NanoGptVideo(conn);
  return undefined;
}

export const hasVideo = (conn: Connection) => !!videoBackendFor(conn);

export type { VideoBackend, VideoModel } from './types';
export { closestRatio, defaultVideoModel, estimateVideoSize, fitsImage, snapDuration } from './types';
