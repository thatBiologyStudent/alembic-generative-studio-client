import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Heart,
  LayoutGrid,
  MessageSquarePlus,
  MoreVertical,
  Send,
  Trash2,
} from 'lucide-react';
import { pickForDramatis, useDramatis } from '../../lib/dramatis';
import { db, type Project } from '../../db/schema';
import { deleteImage } from '../../db/repo';
import { useBlobUrl } from '../../components/common';
import { downloadBlob, extFromType } from '../../lib/image';
import { useUI } from '../../store/ui';
import { MaskCanvas } from './MaskCanvas';
import { CutoutStage } from './Cutout';
import { CropStage } from './Crop';
import { PhoneToolPanel } from './PhoneToolPanel';
import { askConfirm } from '../../components/ConfirmDialog';
import { useIsMobile } from '../../lib/useMobile';
import { useTools } from './ToolsContext';

export function Viewer({ project, imageId }: { project: Project; imageId: string }) {
  const img = useLiveQuery(() => db.images.get(imageId), [imageId], null);
  const ids = useLiveQuery(
    async () =>
      (await db.images.where('[projectId+createdAt]').between([project.id, 0], [project.id, Infinity]).reverse().primaryKeys()) as string[],
    [project.id],
  );
  const url = useBlobUrl(img?.blob);
  const isVideo = img?.blob.type.startsWith('video/') ?? false;
  const { setViewing, attach, toast } = useUI.getState();
  const mobile = useIsMobile();
  // tool state is shared with the tool panels (phone docked panel / desktop inspector) via the context
  const { tab, brush, setBrush, erase, mask } = useTools();
  const inspectorTab = useUI((s) => s.inspectorTab[project.id] ?? 'assistant');
  // on desktop the tool overlays only draw while the inspector is on the Image tab
  const activeTab = mobile || inspectorTab === 'image' ? tab : 'info';
  const dramatis = useDramatis((s) => s.session);
  const stage = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ w: 0, h: 0 });
  const [menu, setMenu] = useState(false);

  const idx = ids?.indexOf(imageId) ?? -1;
  const go = (d: number) => {
    if (!ids?.length) return;
    const n = ids[(idx + d + ids.length) % ids.length];
    if (n) setViewing(project.id, n);
  };
  const close = () => setViewing(project.id, undefined);

  const remove = async () => {
    if (!img) return;
    if (!(await askConfirm(isVideo ? 'Delete this video from the gallery?' : 'Delete this image?'))) return;
    const next = ids && ids.length > 1 ? ids[(idx + 1) % ids.length] : undefined;
    await deleteImage(img.id);
    setViewing(project.id, next !== img.id ? next : undefined);
  };

  // fit image into stage
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el || !img) return;
    const calc = () => {
      const pad = 24;
      const W = el.clientWidth - pad * 2;
      const H = el.clientHeight - pad * 2;
      const s = Math.min(W / img.width, H / img.height, 4);
      setFit({ w: Math.max(1, Math.floor(img.width * s)), h: Math.max(1, Math.floor(img.height * s)) });
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [img?.width, img?.height, img]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === '[') setBrush((b) => Math.max(4, b - 8));
      else if (e.key === ']') setBrush((b) => Math.min(400, b + 8));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // image deleted / gone
  useEffect(() => {
    if (img === undefined) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img]);

  if (!img) return null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {mobile ? (
        /* phone top bar: back, position + size/seed, favourite, download, "…" menu for the rest */
        <div className="flex h-12 shrink-0 items-center gap-1 border-b border-[#212129] bg-[#0F0F13] px-2">
          <button className="btn-ghost" onClick={close} title="Back to grid" aria-label="Back to grid">
            <ChevronLeft size={18} />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="text-[13px] font-semibold text-[#ECEAE4] tabular-nums">
              {idx + 1} / {ids?.length ?? 0}
            </div>
            <div className="truncate font-mono text-[10px] text-[#706D64]">
              {img.width}×{img.height}
              {img.seed !== undefined ? ` · seed ${img.seed}` : ''}
            </div>
          </div>
          <button className="btn-ghost" title="Favourite" aria-label="Favourite" onClick={() => db.images.update(img.id, { favorite: img.favorite ? 0 : 1 })}>
            <Heart size={16} className={img.favorite ? 'fill-pink-500 text-pink-500' : ''} />
          </button>
          <button
            className="btn-ghost"
            title="Download"
            aria-label="Download"
            onClick={() => downloadBlob(img.blob, `${img.id}.${extFromType(img.blob.type)}`)}
          >
            <Download size={16} />
          </button>
          <div className="relative">
            <button className="btn-ghost" title="More actions" aria-label="More actions" onClick={() => setMenu((m) => !m)}>
              <MoreVertical size={16} />
            </button>
            {menu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
                <div className="absolute top-full right-0 z-20 mt-1 w-44 rounded-lg border border-line bg-panel2 p-1 shadow-xl">
                  <button className="btn-ghost w-full justify-start" onClick={() => (go(-1), setMenu(false))}>
                    <ChevronLeft size={14} /> Previous
                  </button>
                  <button className="btn-ghost w-full justify-start" onClick={() => (go(1), setMenu(false))}>
                    <ChevronRight size={14} /> Next
                  </button>
                  {!isVideo && (
                    <button
                      className="btn-ghost w-full justify-start"
                      onClick={() => (attach(project.id, img.id), toast('Attached to chat', 'info'), setMenu(false))}
                    >
                      <MessageSquarePlus size={14} /> Use in chat
                    </button>
                  )}
                  <button className="btn-ghost w-full justify-start" onClick={() => (url && window.open(url, '_blank'), setMenu(false))}>
                    <ExternalLink size={14} /> Open original
                  </button>
                  {dramatis && !isVideo && (
                    <button className="btn-ghost w-full justify-start" onClick={() => (void pickForDramatis(img.blob), setMenu(false))}>
                      <Send size={14} /> Use in Dramatis
                    </button>
                  )}
                  <button className="btn-ghost w-full justify-start text-red-400" onClick={() => (setMenu(false), void remove())}>
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* desktop top bar (unchanged) */
        <div className="flex items-center gap-0.5 border-b border-line px-1 py-1.5 sm:gap-1 sm:px-2">
          <button className="btn-ghost" onClick={close} title="Back to grid (Esc)">
            <LayoutGrid size={15} /> <span className="hidden text-xs sm:inline">Grid</span>
          </button>
          <div className="mx-2 hidden h-4 w-px bg-line sm:block" />
          <button className="btn-ghost" onClick={() => go(-1)} title="Previous (←)">
            <ChevronLeft size={16} />
          </button>
          <span className="w-12 text-center text-xs text-muted tabular-nums sm:w-16">
            {idx + 1} / {ids?.length ?? 0}
          </span>
          <button className="btn-ghost" onClick={() => go(1)} title="Next (→)">
            <ChevronRight size={16} />
          </button>
          <span className="ml-2 hidden truncate text-xs text-muted sm:inline">
            {img.width}×{img.height} · {img.op}
            {img.seed !== undefined ? ` · seed ${img.seed}` : ''}
          </span>
          <div className="flex-1" />
          {dramatis && !isVideo && (
            <button
              className="btn-primary mr-1 shrink-0 px-2.5 py-1 text-xs whitespace-nowrap"
              title={`Send this picture to ${dramatis.characterName} in Dramatis`}
              onClick={() => void pickForDramatis(img.blob)}
            >
              <Send size={13} /> Use in Dramatis
            </button>
          )}
          {!isVideo && (
            <button className="btn-ghost" title="Use in chat" onClick={() => (attach(project.id, img.id), toast('Attached to chat', 'info'))}>
              <MessageSquarePlus size={15} />
            </button>
          )}
          <button className="btn-ghost" title="Favourite" onClick={() => db.images.update(img.id, { favorite: img.favorite ? 0 : 1 })}>
            <Heart size={15} className={img.favorite ? 'fill-pink-500 text-pink-500' : ''} />
          </button>
          <button className="btn-ghost" title="Open original in new tab" onClick={() => url && window.open(url, '_blank')}>
            <ExternalLink size={15} />
          </button>
          <button className="btn-ghost" title="Download" onClick={() => downloadBlob(img.blob, `${img.id}.${extFromType(img.blob.type)}`)}>
            <Download size={15} />
          </button>
          <button className="btn-ghost text-red-400" title="Delete" onClick={() => void remove()}>
            <Trash2 size={15} />
          </button>
        </div>
      )}

      <div ref={stage} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#09090b]">
        {url && fit.w > 0 && (
          <div className="checker relative shadow-2xl" style={{ width: fit.w, height: fit.h }}>
            {isVideo ? (
              <video src={url} controls playsInline className="absolute inset-0 h-full w-full" />
            ) : activeTab === 'cutout' ? (
              <CutoutStage image={img} />
            ) : (
              <img src={url} alt={img.prompt ?? ''} className="absolute inset-0 h-full w-full select-none" draggable={false} />
            )}
            {!isVideo && activeTab === 'crop' && <CropStage image={img} width={fit.w} height={fit.h} />}
            {!isVideo && activeTab === 'edit' && <MaskCanvas key={img.id} ref={mask} width={img.width} height={img.height} brush={brush} erase={erase} />}
          </div>
        )}
      </div>

      {/* phone: docked tool panel under the image (desktop: tools live in the inspector); videos have no image tools */}
      {mobile && !isVideo && <PhoneToolPanel project={project} image={img} imageId={imageId} />}
    </div>
  );
}
