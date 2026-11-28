export interface VideoModel {
  id: string;
  name: string;
  /**
   * How a seamless loop is made: 'frames' = the image is sent as first AND last frame;
   * 'pingpong' = the model only takes a first frame, so the clip plays forward then backward.
   */
  loop: 'frames' | 'pingpong';
  /** the lengths the model accepts (seconds); empty = any length between min and max */
  durations?: number[];
  minDuration?: number;
  maxDuration?: number;
  /** short extra info for the picker (price, limits, NSFW) */
  note?: string;
  /** USD per second at the resolution Alembic asks for, when the catalogue says (picks the default model) */
  perSecond?: number;
  /** the resolution Alembic asks for (the lowest on offer), e.g. "480p"; undefined = the provider decides */
  resolution?: string;
  /** output ratios the model can make ("16:9", "1:1", …); undefined = it follows the image's own ratio */
  aspectRatios?: string[];
  /** the exact size Alembic asks for, when it computes one (replaces the estimate) */
  exactSize?: (width: number, height: number) => { width: number; height: number };
}

export const parseRatio = (r: string) => {
  const m = /^(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)$/.exec(r.trim());
  return m ? +m[1] / +m[2] : NaN;
};

/** The model's output ratio closest to the image (undefined when the model follows the image anyway). */
export function closestRatio(m: VideoModel, w: number, h: number): string | undefined {
  if (!m.aspectRatios?.length) return undefined;
  const want = Math.log(w / h);
  return [...m.aspectRatios].filter((r) => Number.isFinite(parseRatio(r))).sort((a, b) => Math.abs(Math.log(parseRatio(a)) - want) - Math.abs(Math.log(parseRatio(b)) - want))[0];
}

/** True when the model can make a video in (about) the image's own ratio, so nothing gets cut off. */
export function fitsImage(m: VideoModel, w: number, h: number): boolean {
  const r = closestRatio(m, w, h);
  return !r || Math.abs(Math.log(parseRatio(r) / (w / h))) < 0.04;
}

/** Default model: among those that keep the image's ratio, the cheapest that loops with first = last frame, else the cheapest, else the first. */
export function defaultVideoModel(list: VideoModel[], w?: number, h?: number): VideoModel | undefined {
  const fitting = w && h ? list.filter((m) => fitsImage(m, w, h)) : list;
  const pool = fitting.length ? fitting : list;
  const priced = (l: VideoModel[]) => l.filter((m) => m.perSecond != null).sort((a, b) => a.perSecond! - b.perSecond!)[0];
  return priced(pool.filter((m) => m.loop === 'frames')) ?? priced(pool) ?? pool[0];
}

/** Rough size of the video: the short side from the resolution ("480p" → 480), the long side from the ratio. */
export function estimateVideoSize(m: VideoModel, w: number, h: number): { width: number; height: number } | undefined {
  if (m.exactSize) return m.exactSize(w, h);
  const short = m.resolution ? parseInt(m.resolution, 10) : NaN;
  if (!Number.isFinite(short) || !/p$/i.test(m.resolution ?? '')) return undefined;
  const ratio = closestRatio(m, w, h);
  const r = ratio ? parseRatio(ratio) : w / h;
  const even = (v: number) => Math.round(v / 2) * 2;
  return r >= 1 ? { width: even(short * r), height: short } : { width: short, height: even(short / r) };
}

export interface AnimateOptions {
  prompt: string;
  model: VideoModel;
  /** seconds; snapped to what the model accepts */
  duration: number;
  /** ask for a seamless loop (first frame = last frame) when the model can do it */
  loop: boolean;
  /** the source image size, to ask for the output ratio closest to it */
  width: number;
  height: number;
  signal?: AbortSignal;
  onProgress?: (p: number) => void;
  /** extra facts about the run (job id, what the provider says it rendered) for the Info panel */
  onDetails?: (d: Record<string, string>) => void;
  /** the image was padded for the provider: keep only this part of the video (fractions of its width / height) */
  onCrop?: (crop: { x: number; y: number; w: number; h: number }) => void;
}

/** Image-to-video: the image is the first frame (and the last one for loops). Silent and low resolution: the result becomes an animated WebP. */
export interface VideoBackend {
  listModels(): Promise<VideoModel[]>;
  animate(image: Blob, o: AnimateOptions): Promise<Blob>;
}

/** The accepted duration nearest to the wish (the larger one on a tie), or the wish clamped to min/max. */
export function snapDuration(m: VideoModel, want: number): number {
  if (m.durations?.length) return [...m.durations].sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || b - a)[0];
  return Math.max(m.minDuration ?? 1, Math.min(m.maxDuration ?? 30, Math.round(want)));
}

const RES_ORDER = ['360p', '480p', '540p', '576p', '720p', '768p', '1K', '1080p', '2K', '4K'];
/** The lowest resolution on offer (the animation is scaled down anyway). */
export function lowestResolution(list: string[] | undefined): string | undefined {
  if (!list?.length) return undefined;
  const rank = (r: string) => {
    const i = RES_ORDER.indexOf(r);
    return i < 0 ? 99 : i;
  };
  return [...list].sort((a, b) => rank(a) - rank(b))[0];
}

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      rej(new DOMException('Aborted', 'AbortError'));
    });
  });
