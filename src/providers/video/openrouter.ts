import type { Connection } from '../../db/schema';
import { apiFetch, apiJson, trimUrl, via } from '../../lib/http';
import { blobToDataUrl, resizeBlob } from '../../lib/image';
import { closestRatio, lowestResolution, sleep, snapDuration, type AnimateOptions, type VideoBackend, type VideoModel } from './types';

interface ORVideoModel {
  id: string;
  name: string;
  supported_durations?: number[] | null;
  supported_resolutions?: string[] | null;
  supported_frame_images?: string[] | null;
  supported_aspect_ratios?: string[] | null;
  pricing_skus?: Record<string, string> | null;
}

/** OpenRouter's asynchronous video API: POST /videos, poll the job, download unsigned_urls[0] with the API key. */
export class OpenRouterVideo implements VideoBackend {
  private catalog?: Promise<ORVideoModel[]>;
  constructor(private conn: Connection) {}

  private get base() {
    return trimUrl(this.conn.baseUrl || 'https://openrouter.ai/api/v1');
  }
  private headers(): Record<string, string> {
    if (!this.conn.apiKey) throw new Error('OpenRouter: add your API key.');
    return { Authorization: `Bearer ${this.conn.apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Alembic Generative Studio' };
  }

  private models(): Promise<ORVideoModel[]> {
    this.catalog ??= apiJson<{ data: ORVideoModel[] }>(via(this.conn, `${this.base}/videos/models`)).then((r) => r.data ?? []);
    return this.catalog;
  }

  async listModels(): Promise<VideoModel[]> {
    const list = await this.models();
    return list
      .filter((m) => m.supported_frame_images?.includes('first_frame'))
      .map((m) => {
        const durations = (m.supported_durations ?? []).filter((d) => d > 0).sort((a, b) => a - b);
        const low = lowestResolution(m.supported_resolutions ?? undefined);
        const both = !!m.supported_frame_images?.includes('last_frame');
        return {
          id: m.id,
          name: m.name.replace(/^[^:]+:\s*/, ''),
          loop: both ? 'frames' : 'pingpong',
          durations,
          note: [low, priceNote(m.pricing_skus, low)].filter(Boolean).join(', '),
          perSecond: pricePerSecond(m.pricing_skus, low),
          resolution: low,
          aspectRatios: m.supported_aspect_ratios?.length ? m.supported_aspect_ratios : undefined,
        } satisfies VideoModel;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async animate(image: Blob, o: AnimateOptions): Promise<Blob> {
    const { signal } = o;
    const meta = (await this.models()).find((m) => m.id === o.model.id);
    const url = await blobToDataUrl(await resizeBlob(image, 1280, 'image/jpeg', 0.9));
    const frame = (frame_type: string) => ({ type: 'image_url', image_url: { url }, frame_type });
    const body: Record<string, unknown> = {
      model: o.model.id,
      prompt: o.prompt,
      frame_images: [frame('first_frame'), ...(o.loop && o.model.loop === 'frames' ? [frame('last_frame')] : [])],
      duration: snapDuration(o.model, o.duration),
      generate_audio: false,
    };
    const res = lowestResolution(meta?.supported_resolutions ?? undefined);
    if (res) body.resolution = res;
    // without a ratio many models default to 16:9 and crop the image
    const ratio = closestRatio(o.model, o.width, o.height);
    if (ratio) body.aspect_ratio = ratio;
    const job = await apiJson<{ id: string; polling_url?: string; status: string }>(via(this.conn, `${this.base}/videos`), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
      signal,
    });
    const poll = job.polling_url ? (job.polling_url.startsWith('http') ? job.polling_url : new URL(job.polling_url, this.base).href) : `${this.base}/videos/${job.id}`;
    const started = Date.now();
    let tick = 0;
    for (;;) {
      await sleep(tick < 6 ? 5000 : 10000, signal);
      const s = await apiJson<{ status: string; unsigned_urls?: string[]; urls?: string[]; error?: string }>(via(this.conn, poll), { headers: this.headers(), signal });
      o.onProgress?.(Math.min(0.9, 0.05 + tick++ * 0.02));
      if (s.status === 'completed') {
        const out = s.unsigned_urls?.[0] ?? `${this.base}/videos/${job.id}/content?index=0`;
        const blob = await (await apiFetch(via(this.conn, out), { headers: this.headers(), signal })).blob();
        o.onProgress?.(1);
        return blob;
      }
      if (['failed', 'cancelled', 'expired'].includes(s.status)) throw new Error(`OpenRouter could not make the video (${s.status}): ${s.error || 'no reason given'}`);
      if (Date.now() - started > 30 * 60_000) throw new Error('OpenRouter did not finish the video within 30 minutes.');
    }
  }
}

/** "~$0.05/s" for the lowest resolution without audio, when the SKUs say so. */
function priceNote(skus: Record<string, string> | null | undefined, res?: string): string {
  const v = pricePerSecond(skus, res);
  return v == null ? '' : `~$${+v.toFixed(3)}/s`;
}

/** USD per second for the lowest resolution without audio (SKUs are dollars, or cents in *cents* SKUs). */
function pricePerSecond(skus: Record<string, string> | null | undefined, res?: string): number | undefined {
  if (!skus) return undefined;
  const entries = Object.entries(skus).filter(([k]) => /second/.test(k) && !/with_audio(?!_)|reference|continuation|long_|4k|2k/i.test(k));
  if (!entries.length) return undefined;
  const pick = entries.find(([k]) => res && k.endsWith(res)) ?? entries.find(([k]) => /without_audio$/.test(k)) ?? entries[0];
  const v = parseFloat(pick[1]);
  if (!Number.isFinite(v)) return undefined;
  return /cents/.test(pick[0]) ? v / 100 : v;
}
