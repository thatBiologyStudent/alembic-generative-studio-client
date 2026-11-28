import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Film } from 'lucide-react';
import { db, type ImageRecord, type Project } from '../../db/schema';
import { saveImage } from '../../db/repo';
import { SogniImageBackend } from '../../providers/image/sogni';
import { videoToAnimatedWebp } from '../../lib/animwebp';
import { useUI } from '../../store/ui';
import { Spinner } from '../../components/common';

/** Sogni image-to-video models covered by the Unlimited plan (open models; Seedance and Wan 3 are vendor models, not offered). */
const VIDEO_MODELS = [
  { id: 'ltx25', name: 'LTX 2.5', note: 'Sogni default, good motion' },
  { id: 'ltx23', name: 'LTX 2.3', note: 'previous LTX' },
  { id: 'wan22', name: 'WAN 2.2', note: 'up to 10 s' },
  { id: 'minimax-h3-fasth3-i2v-turbo', name: 'MiniMax H3 Turbo', note: 'clips are at least ~5 s' },
];

const DEFAULT_PROMPT =
  'Subtle idle animation: the character breathes slowly, blinks, and hair and clothes sway gently. The pose stays the same. Static camera, no zoom.';

interface Prefs {
  prompt: string;
  model: string;
  duration: number;
  loop: boolean;
  fps: number;
  edge: number;
  quality: number;
}
const DEFAULTS: Prefs = { prompt: DEFAULT_PROMPT, model: 'ltx25', duration: 5, loop: true, fps: 12, edge: 384, quality: 0.8 };
const KEY = 'alembic.animatePrefs';

function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return DEFAULTS;
  }
}

/** Animate tab: image → short silent Sogni video → looping animated WebP, saved as a new image. */
export function AnimateTab({ project, image }: { project: Project; image: ImageRecord }) {
  const conns = useLiveQuery(() => db.connections.filter((c) => c.imageApi === 'sogni').toArray(), []);
  const [p, setP] = useState<Prefs>(loadPrefs);
  const [connId, setConnId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('');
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

  if (!conns) return null;
  const conn = conns.find((c) => c.id === connId) ?? conns[0];
  if (!conn)
    return (
      <p className="text-xs text-muted">
        Animating uses Sogni AI&rsquo;s image-to-video models. Add a Sogni connection in Settings (an Unlimited plan covers LTX, WAN 2.2 and MiniMax H3).
      </p>
    );

  const animated = image.params?.animated === true;
  const maxDur = p.model === 'wan22' ? 10 : 20;

  const run = async () => {
    setBusy(true);
    const ui = useUI.getState();
    const job = ui.addJob({ projectId: project.id, label: `Animating: ${p.prompt}`, count: 1 });
    try {
      setStage('Sogni is rendering the video…');
      const video = await new SogniImageBackend(conn).animate(image.blob, {
        prompt: p.prompt.trim() || DEFAULT_PROMPT,
        videoModel: p.model,
        duration: Math.max(2, Math.min(maxDur, p.duration)),
        loop: p.loop,
        signal: job.abort.signal,
        onProgress: (x) => useUI.getState().updateJob(job.id, { progress: x * 0.85 }),
      });
      setStage('Converting to animated WebP…');
      const out = await videoToAnimatedWebp(video, {
        fps: p.fps,
        maxEdge: p.edge,
        quality: p.quality,
        signal: job.abort.signal,
        onProgress: (x) => useUI.getState().updateJob(job.id, { progress: 0.85 + x * 0.15 }),
      });
      const rec = await saveImage(project.id, out.blob, {
        op: 'animate',
        prompt: p.prompt,
        backend: 'Sogni AI',
        model: VIDEO_MODELS.find((m) => m.id === p.model)?.name ?? p.model,
        parentId: image.id,
        params: {
          animated: true,
          frames: out.frames,
          fps: p.fps,
          duration: `${(out.frames / p.fps).toFixed(1)} s`,
          loop: p.loop,
          from: `${image.width}×${image.height}`,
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
        <div className="mb-1 text-muted">Motion (what moves, not what the image shows)</div>
        <textarea className="input h-16 w-full resize-y" value={p.prompt} onChange={(e) => set({ prompt: e.target.value })} />
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        {conns.length > 1 && (
          <label>
            <div className="mb-1 text-muted">Connection</div>
            <select className="input py-0.5" value={conn.id} onChange={(e) => setConnId(e.target.value)}>
              {conns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <div className="mb-1 text-muted">Video model</div>
          <select className="input py-0.5" value={p.model} onChange={(e) => set({ model: e.target.value })}>
            {VIDEO_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.note})
              </option>
            ))}
          </select>
        </label>
        <label>
          <div className="mb-1 text-muted">Length (s)</div>
          <input className="input w-14 py-0.5" type="number" min={2} max={maxDur} value={p.duration} onChange={(e) => set({ duration: +e.target.value || 5 })} />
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
          <select className="input py-0.5" value={p.edge} onChange={(e) => set({ edge: +e.target.value })}>
            {[128, 192, 256, 384, 512, 768].map((px) => (
              <option key={px} value={px}>
                {px}px
              </option>
            ))}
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
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={p.loop} onChange={(e) => set({ loop: e.target.checked })} />
        Seamless loop (the image is the first and the last frame)
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary" disabled={busy} onClick={() => void run()}>
          {busy ? <Spinner /> : <Film size={14} />} Animate
        </button>
        <span className="text-[11px] text-muted">
          {stage ||
            `Silent 480p video on Sogni, then a looping animated WebP of about ${p.duration * p.fps} frames. Videos use more of your daily Sogni capacity than images. The original stays as it is.`}
        </span>
      </div>
    </div>
  );
}
