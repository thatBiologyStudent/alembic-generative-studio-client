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
}

/** Default model: the cheapest one that loops with first = last frame, else the cheapest, else the first. */
export function defaultVideoModel(list: VideoModel[]): VideoModel | undefined {
  const priced = (l: VideoModel[]) => l.filter((m) => m.perSecond != null).sort((a, b) => a.perSecond! - b.perSecond!)[0];
  return priced(list.filter((m) => m.loop === 'frames')) ?? priced(list) ?? list[0];
}

export interface AnimateOptions {
  prompt: string;
  model: VideoModel;
  /** seconds; snapped to what the model accepts */
  duration: number;
  /** ask for a seamless loop (first frame = last frame) when the model can do it */
  loop: boolean;
  signal?: AbortSignal;
  onProgress?: (p: number) => void;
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
