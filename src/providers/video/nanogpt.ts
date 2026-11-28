import type { Connection } from '../../db/schema';
import { apiFetch, apiJson, trimUrl, via } from '../../lib/http';
import { blobToDataUrl, resizeBlob } from '../../lib/image';
import { closestRatio, lowestResolution, sleep, snapDuration, type AnimateOptions, type VideoBackend, type VideoModel } from './types';

interface Param {
  type?: string;
  description?: string;
  default?: unknown;
  options?: { value: unknown; label?: string }[];
  min?: number;
  max?: number;
}
interface NGVideoModel {
  id: string;
  name?: string;
  capabilities?: { image_to_video?: boolean; nsfw?: boolean };
  pricing?: { per_second_by_resolution?: Record<string, number>; minimum?: number; per_video?: number };
  supported_parameters?: { parameters?: Record<string, Param> };
}

/** Image-to-video models only: avatars, lip-sync, upscalers, editors and other special tools need other inputs. */
const NOT_I2V = /avatar|lip-?sync|talking|motion-control|reference-to-video|upscal|edit|extend|face-?swap|3d-to-video|s2v|speech|infinitetalk|multi-angle|alpha-gen|\/animate$|longstories|omnihuman|waver|magihuman/i;

/** NanoGPT's video API: POST /api/generate-video, poll /api/video/status, download data.output.video.url. */
export class NanoGptVideo implements VideoBackend {
  private catalog?: Promise<NGVideoModel[]>;
  constructor(private conn: Connection) {}

  /** API root (https://nano-gpt.com): the connection's base URL ends in /api/v1 for chat */
  private get origin() {
    try {
      return new URL(trimUrl(this.conn.baseUrl || 'https://nano-gpt.com/api/v1')).origin;
    } catch {
      return 'https://nano-gpt.com';
    }
  }
  private headers(): Record<string, string> {
    if (!this.conn.apiKey) throw new Error('NanoGPT: add your API key.');
    return { 'x-api-key': this.conn.apiKey, 'Content-Type': 'application/json' };
  }

  private models(): Promise<NGVideoModel[]> {
    this.catalog ??= apiJson<{ data: NGVideoModel[] }>(via(this.conn, `${this.origin}/api/v1/video-models?detailed=true`)).then((r) => r.data ?? []);
    return this.catalog;
  }

  async listModels(): Promise<VideoModel[]> {
    return (await this.models())
      .filter((m) => m.capabilities?.image_to_video && !NOT_I2V.test(`${m.id} ${m.name ?? ''}`))
      .map((m) => {
        const p = m.supported_parameters?.parameters ?? {};
        const d = p.duration;
        const durations = (d?.options ?? []).map((o) => Number(o.value)).filter((n) => Number.isFinite(n) && n > 0);
        const low = lowestResolution(p.resolution?.options?.map((o) => String(o.value)));
        return {
          id: m.id,
          name: m.name || m.id,
          loop: p.lastImageUrl ? 'frames' : 'pingpong',
          durations: durations.sort((a, b) => a - b),
          ...(d?.min != null ? { minDuration: d.min } : {}),
          ...(d?.max != null ? { maxDuration: d.max } : {}),
          note: [low, priceNote(m, low), m.capabilities?.nsfw ? 'NSFW ok' : ''].filter(Boolean).join(', '),
          perSecond: perSecondOf(m, low),
          resolution: low,
          aspectRatios: fixedRatios(p.aspect_ratio),
        } satisfies VideoModel;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async animate(image: Blob, o: AnimateOptions): Promise<Blob> {
    const { signal } = o;
    const meta = (await this.models()).find((m) => m.id === o.model.id);
    const p = meta?.supported_parameters?.parameters ?? {};
    // uploads are capped at 4 MB
    const dataUrl = await blobToDataUrl(await resizeBlob(image, 1280, 'image/jpeg', 0.9));
    const body: Record<string, unknown> = { model: o.model.id, prompt: o.prompt, imageDataUrl: dataUrl };
    if (o.loop && o.model.loop === 'frames') body.lastImageUrl = dataUrl;
    const dur = snapDuration(o.model, o.duration);
    if (p.duration) {
      // send the duration the way the model lists it ("5" or 5)
      const opt = p.duration.options?.find((x) => Number(x.value) === dur);
      body.duration = opt ? opt.value : typeof p.duration.default === 'string' ? String(dur) : dur;
    }
    const res = lowestResolution(p.resolution?.options?.map((x) => String(x.value)));
    if (res) body.resolution = res;
    if (p.mode?.options?.some((x) => x.value === 'image-to-video')) body.mode = 'image-to-video';
    // keep the image's shape: "auto" where offered, else the closest fixed ratio (many default to 16:9 and crop)
    if (p.aspect_ratio?.options?.some((x) => x.value === 'auto')) body.aspect_ratio = 'auto';
    else {
      const ratio = closestRatio(o.model, o.width, o.height);
      if (ratio) body.aspect_ratio = ratio;
    }
    // silent: the animation drops the sound anyway, and audio can cost extra
    for (const k of ['generateAudio', 'generate_audio', 'enable_audio', 'sound', 'save_audio'])
      if (p[k] && (p[k].type === 'boolean' || typeof p[k].default === 'boolean')) body[k] = false;

    const job = await apiJson<{ runId?: string; id?: string }>(via(this.conn, `${this.origin}/api/generate-video`), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
      signal,
    });
    const id = job.runId ?? job.id;
    if (!id) throw new Error('NanoGPT did not return a job id.');
    const started = Date.now();
    let tick = 0;
    for (;;) {
      await sleep(5000, signal);
      const s = await apiJson<{ data?: { status?: string; output?: { video?: { url?: string } }; error?: string; userFriendlyError?: string } }>(
        via(this.conn, `${this.origin}/api/video/status?requestId=${encodeURIComponent(id)}`),
        { headers: this.headers(), signal },
      );
      const st = s.data?.status;
      o.onProgress?.(Math.min(0.9, 0.05 + tick++ * 0.015));
      if (st === 'COMPLETED') {
        const url = s.data?.output?.video?.url;
        if (!url) throw new Error('NanoGPT finished but returned no video link.');
        const abs = url.startsWith('http') ? url : `${this.origin}${url}`;
        const blob = await (await apiFetch(via(this.conn, abs), { headers: { 'x-api-key': this.conn.apiKey ?? '' }, signal })).blob();
        o.onProgress?.(1);
        return blob;
      }
      if (st === 'FAILED' || st === 'CANCELED') throw new Error(`NanoGPT could not make the video: ${s.data?.userFriendlyError || s.data?.error || st}`);
      if (Date.now() - started > 30 * 60_000) throw new Error('NanoGPT did not finish the video within 30 minutes.');
    }
  }
}

/** The fixed output ratios, or undefined when the model follows the start image ("auto", or says so). */
function fixedRatios(ar?: Param): string[] | undefined {
  const opts = (ar?.options ?? []).map((x) => String(x.value));
  if (!opts.length || opts.includes('auto') || /follows the (starting|start) image|preserve their source/i.test(ar?.description ?? '')) return undefined;
  return opts;
}

function perSecondOf(m: NGVideoModel, res?: string): number | undefined {
  const per = m.pricing?.per_second_by_resolution;
  if (!per) return undefined;
  const v = (res ? per[res] : undefined) ?? Math.min(...Object.values(per));
  return Number.isFinite(v) ? v : undefined;
}

function priceNote(m: NGVideoModel, res?: string): string {
  const v = perSecondOf(m, res);
  if (v != null) return `~$${+v.toFixed(3)}/s`;
  if (m.pricing?.per_video) return `$${m.pricing.per_video}/video`;
  if (m.pricing?.minimum) return `from $${m.pricing.minimum}`;
  return '';
}
