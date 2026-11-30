import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Film, Wand2 } from 'lucide-react';
import { db, type ImageRecord, type Project } from '../../db/schema';
import { saveImage } from '../../db/repo';
import { isNative } from '../../lib/native';
import { closestRatio, defaultVideoModel, estimateVideoSize, fitsImage, snapDuration, videoBackendFor, type VideoModel } from '../../providers/video';
import { ratioLabel } from '../../lib/size';
import { videoToAnimatedWebp } from '../../lib/animwebp';
import { useUI } from '../../store/ui';
import { Spinner } from '../../components/common';
import { askVision } from '../../agent/vision';

const DEFAULT_PROMPT =
  'Subtle idle animation: the character breathes slowly, blinks, and hair and clothes sway gently. The pose stays the same. Static camera, no zoom.';

interface Prefs {
  prompt: string;
  connId?: string;
  /** chosen video model per connection */
  models: Record<string, string>;
  duration: number;
  loop: boolean;
  fps: number;
  edge: number;
  quality: number;
}
const DEFAULTS: Prefs = { prompt: DEFAULT_PROMPT, models: {}, duration: 5, loop: true, fps: 12, edge: 384, quality: 0.8 };
const KEY = 'alembic.animatePrefs';

function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...raw, models: raw.models ?? {} };
  } catch {
    return DEFAULTS;
  }
}

const HELPER_SYSTEM = [
  'You write motion prompts for an image-to-video model (LTX / WAN / MiniMax / Veo / Kling…) that animates a still image.',
  'Never describe what the image already shows (the model sees it): describe only what MOVES, how, the camera, and the mood of the motion.',
  'Present tense, concrete verbs, one short paragraph of 2-4 sentences. Fit the motion to the clip length: one main action beat for clips up to ~6 s.',
  'No sound, no dialogue, no on-screen text. No new objects or characters appearing.',
  'Answer with the prompt only: no title, no quotes, no explanation.',
].join('\n');

/** Animate tab: image → short silent video (Sogni, OpenRouter or NanoGPT) → looping animated WebP, saved as a new image. */
export function AnimateTab({ project, image }: { project: Project; image: ImageRecord }) {
  const all = useLiveQuery(() => db.connections.toArray(), []);
  const conns = useMemo(() => (all ?? []).filter((c) => videoBackendFor(c)), [all]);
  const [p, setP] = useState<Prefs>(loadPrefs);
  const [models, setModels] = useState<VideoModel[]>();
  const [modelsError, setModelsError] = useState('');
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');
  const [writing, setWriting] = useState(false);
  const { toast, setViewing } = useUI.getState();
  const set = (q: Partial<Prefs>) =>
    setP((old) => {
      const n = { ...old, ...q };
      try {
        localStorage.setItem(KEY, JSON.stringify(n));
      } catch {
        /* per-viewer convenience only */
      }
      return n;
    });

  const conn = conns.find((c) => c.id === p.connId) ?? conns[0];
  const backend = useMemo(() => (conn ? videoBackendFor(conn) : undefined), [conn]);

  useEffect(() => {
    let live = true;
    setModels(undefined);
    setModelsError('');
    backend
      ?.listModels()
      .then((m) => live && setModels(m))
      .catch((e) => live && setModelsError((e as Error).message));
    return () => {
      live = false;
    };
  }, [backend]);

  if (!all) return null;
  if (!conn || !backend)
    return (
      <p className="text-xs text-muted">
        Animating needs a provider with image-to-video: Sogni AI (an Unlimited plan covers LTX, WAN 2.2 and MiniMax H3), OpenRouter or NanoGPT. Add one in Settings.
      </p>
    );

  const model = models?.find((m) => m.id === p.models[conn.id]) ?? (models ? defaultVideoModel(models, image.width, image.height) : undefined);
  const duration = model ? snapDuration(model, p.duration) : p.duration;
  // sizes: the image, the video the provider will make, and the animated WebP
  const fits = !model || fitsImage(model, image.width, image.height);
  const outRatio = model ? closestRatio(model, image.width, image.height) : undefined;
  const vid = model ? estimateVideoSize(model, image.width, image.height) : undefined;
  const base = vid ?? (outRatio ? undefined : { width: image.width, height: image.height });
  // edge 0 = keep the video's size
  const maxEdge = p.edge > 0 ? p.edge : Infinity;
  const scale = base ? Math.min(1, maxEdge / Math.max(base.width, base.height)) : 1;
  const webp = base
    ? `${Math.round(base.width * scale)}×${Math.round(base.height * scale)}`
    : p.edge > 0
      ? `at most ${p.edge}px on the long side`
      : 'the video’s size';
  const pingPong = p.loop && model?.loop === 'pingpong';
  const animated = image.params?.animated === true;

  /** The project's chat model looks at the image and writes a motion prompt (from the user's idea when one is typed). */
  const suggest = async () => {
    setWriting(true);
    const idea = p.prompt.trim() && p.prompt.trim() !== DEFAULT_PROMPT ? p.prompt.trim() : '';
    try {
      const text = await askVision(
        project,
        image.id,
        `Write the motion prompt for a ${duration}-second clip of this image.\n` +
          (p.loop && !pingPong
            ? 'It must loop seamlessly: the clip starts and ends on exactly this image, so every motion returns to the starting pose (idle motion, a gesture that comes back, swaying, breathing). Keep the camera static.\n'
            : pingPong
              ? 'The clip is played forward and then backward as a loop, so use smooth motion that also looks natural in reverse (no walking off, no one-way actions like throwing). Keep the camera static.\n'
              : 'The clip starts on this image and may end somewhere else.\n') +
          'It is used as an animated profile picture for a role-playing character card: keep the character recognisable and in frame, motion lively but not chaotic.\n' +
          (idea ? `The user wants this motion: ${idea}\nTurn it into a good motion prompt, keeping their idea.` : 'Pick motion that suits the character and the scene: personality, idle habits, hair, clothes, light or particles in the scene.'),
        (t) => set({ prompt: t }),
        { maxEdge: 768, system: HELPER_SYSTEM },
      );
      set({ prompt: text.replace(/^["'\s]+|["'\s]+$/g, '') || p.prompt });
    } catch (e) {
      set({ prompt: p.prompt });
      toast(`Could not write a motion prompt: ${(e as Error).message}`);
    } finally {
      setWriting(false);
    }
  };

  const run = async () => {
    if (!model) return;
    setBusy(true);
    const ui = useUI.getState();
    const job = ui.addJob({ projectId: project.id, label: `Animating: ${p.prompt}`, count: 1 });
    try {
      setStage(`${conn.name} is rendering the video…`);
      let details: Record<string, string> = {};
      let crop: { x: number; y: number; w: number; h: number } | undefined;
      const video = await backend.animate(image.blob, {
        onDetails: (d) => (details = d),
        onCrop: (c) => (crop = c),
        prompt: p.prompt.trim() || DEFAULT_PROMPT,
        model,
        duration,
        loop: p.loop,
        width: image.width,
        height: image.height,
        signal: job.abort.signal,
        onProgress: (x) => useUI.getState().updateJob(job.id, { progress: x * 0.85 }),
      });
      if (isNative) {
        setStage('Saving the original video…');
        const original = video.type.startsWith('video/') ? video : new Blob([video], { type: 'video/mp4' });
        await saveImage(project.id, original, {
          op: 'animate',
          prompt: p.prompt,
          backend: conn.name,
          model: model.name,
          parentId: image.id,
        });
      }
      setStage('Converting to animated WebP…');
      const out = await videoToAnimatedWebp(video, {
        fps: p.fps,
        maxEdge,
        quality: p.quality,
        pingPong,
        crop,
        signal: job.abort.signal,
        onProgress: (x) => useUI.getState().updateJob(job.id, { progress: 0.85 + x * 0.15 }),
      });
      const rec = await saveImage(project.id, out.blob, {
        op: 'animate',
        prompt: p.prompt,
        backend: conn.name,
        model: model.name,
        parentId: image.id,
        params: {
          animated: true,
          frames: out.frames,
          fps: p.fps,
          duration: `${(out.frames / p.fps).toFixed(1)} s`,
          loop: p.loop ? (pingPong ? 'forward and back' : 'first = last frame') : false,
          from: `${image.width}×${image.height}`,
          video: `${out.videoWidth}×${out.videoHeight}`,
          ...details,
          sizeKB: Math.round(out.blob.size / 1024),
        },
      });
      toast(`Saved a ${out.width}×${out.height} animated WebP (${out.frames} frames, ${Math.round(out.blob.size / 1024)} KB)`, 'success');
      setViewing(project.id, rec.id);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast(`Could not animate: ${(e as Error).message}`);
    } finally {
      useUI.getState().removeJob(job.id);
      setBusy(false);
      setStage('');
    }
  };

  return (
    <div className="space-y-2.5 text-xs">
      {animated && <p className="text-amber-400">This image is already an animation: animating it again starts from its first frame.</p>}
      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-muted">Motion (what moves, not what the image shows)</span>
          <button
            className="flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 text-zinc-400 hover:text-white disabled:opacity-50"
            disabled={writing || busy}
            onClick={() => void suggest()}
            title="The chat model looks at the image and writes a motion prompt. Type a short idea first (e.g. waves, then smirks) to have it expanded."
          >
            {writing ? <Spinner /> : <Wand2 size={12} />} Write motion prompt
          </button>
        </div>
        <textarea className="input h-20 w-full resize-y" value={p.prompt} disabled={writing} onChange={(e) => set({ prompt: e.target.value })} />
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <label>
          <div className="mb-1 text-muted">Provider</div>
          <select className="input py-0.5" value={conn.id} onChange={(e) => set({ connId: e.target.value })}>
            {conns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 max-w-full">
          <div className="mb-1 text-muted">Video model</div>
          {models ? (
            <select className="input max-w-full py-0.5" value={model?.id ?? ''} onChange={(e) => set({ models: { ...p.models, [conn.id]: e.target.value } })}>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.note ? ` (${m.note})` : ''}
                  {m.loop === 'pingpong' ? ' · first frame only' : ''}
                  {fitsImage(m, image.width, image.height) ? '' : ` · crops to ${closestRatio(m, image.width, image.height)}`}
                </option>
              ))}
            </select>
          ) : modelsError ? (
            <span className="text-red-400">Could not load the models: {modelsError}</span>
          ) : (
            <span className="text-muted">
              <Spinner /> loading…
            </span>
          )}
        </label>
        <label>
          <div className="mb-1 text-muted">Length (s)</div>
          {model?.durations?.length ? (
            <select className="input py-0.5" value={duration} onChange={(e) => set({ duration: +e.target.value })}>
              {model.durations.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="input w-14 py-0.5"
              type="number"
              min={model?.minDuration ?? 2}
              max={model?.maxDuration ?? 20}
              value={p.duration}
              onChange={(e) => set({ duration: +e.target.value || 5 })}
            />
          )}
        </label>
        <label>
          <div className="mb-1 text-muted">FPS</div>
          <select className="input py-0.5" value={p.fps} onChange={(e) => set({ fps: +e.target.value })}>
            {[8, 10, 12, 15, 20, 24].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          <div className="mb-1 text-muted">Size (longest edge)</div>
          <select
            className="input py-0.5"
            value={p.edge}
            onChange={(e) => set({ edge: +e.target.value })}
            title="The animated WebP is never larger than the video. Bigger sizes make much bigger files."
          >
            {[128, 192, 256, 384, 512, 768, 1024, 1280].map((px) => (
              <option key={px} value={px}>
                {px}px
              </option>
            ))}
            <option value={0}>Video size</option>
          </select>
        </label>
        <label>
          <div className="mb-1 text-muted">Quality</div>
          <select className="input py-0.5" value={p.quality} onChange={(e) => set({ quality: +e.target.value })}>
            {[0.6, 0.7, 0.8, 0.9].map((q) => (
              <option key={q} value={q}>
                {Math.round(q * 100)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {model && (
        <div className="text-zinc-300">
          <span className="text-muted">Image</span> {image.width}×{image.height} ({ratioLabel(image.width, image.height)}) <span className="text-muted">→ video</span>{' '}
          {vid ? `${model.exactSize ? '' : '≈ '}${vid.width}×${vid.height}` : outRatio ? outRatio : 'same shape'}
          {model.resolution ? ` (${model.resolution})` : ' (provider’s size)'} <span className="text-muted">→ animated WebP</span> {webp}
        </div>
      )}
      {model && !fits && (
        <p className="text-amber-400">
          {model.name} only makes {model.aspectRatios?.join(' / ')} videos: your {ratioLabel(image.width, image.height)} image will be cut to {outRatio}. Pick a model without
          &ldquo;crops&rdquo; in the list, or crop the image to {outRatio} first.
        </p>
      )}
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={p.loop} onChange={(e) => set({ loop: e.target.checked })} />
        {pingPong
          ? 'Seamless loop: this model only takes a first frame, so the clip plays forward, then backward'
          : 'Seamless loop (the image is the first and the last frame)'}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" disabled={busy || !model} onClick={() => void run()}>
          {busy ? <Spinner /> : <Film size={14} />} Animate
        </button>
        <span className="text-[11px] text-muted">
          {stage ||
            `A silent low-resolution ${duration} s clip, then a looping animated WebP of about ${duration * p.fps * (pingPong ? 2 : 1)} frames. The original stays as it is.`}
        </span>
      </div>
    </div>
  );
}
