import type { ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Accessibility,
  Brush,
  Crop as CropIcon,
  FileText,
  Film,
  Layers,
  Maximize2,
  Palette,
  Scissors,
  Trash2,
  UserRound,
} from 'lucide-react';
import { db, type ImageRecord, type Project } from '../../db/schema';
import { useUI, type InspectorTab } from '../../store/ui';
import { Badge, Button, Section, Tabs, cx } from '../../ui';
import { ChatPanel, clearChat } from '../chat/ChatPanel';
import { GenSettingsInline } from '../workspace/GenSettings';
import { ActionToolPanel, InfoTab, type ActionTab } from '../viewer/ActionsPanel';
import { useTools } from '../viewer/ToolsContext';

/** Desktop right column: Assistant (chat) · Generate (settings) · Image (tools) tabs, per project. */
export function Inspector({ projectId }: { projectId: string }) {
  const project = useLiveQuery(() => db.projects.get(projectId), [projectId], null);
  const tab = useUI((s) => s.inspectorTab[projectId] ?? 'assistant');
  const viewing = useUI((s) => s.viewing[projectId]);
  const busy = useUI((s) => !!s.busy[projectId]);
  const image = useLiveQuery(() => (viewing ? db.images.get(viewing) : undefined), [viewing]);
  const msgCount = useLiveQuery(() => db.messages.where('projectId').equals(projectId).count(), [projectId]);

  if (!project) return null;

  const setTab = (t: InspectorTab) => useUI.getState().setInspectorTab(projectId, t);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Mezzanine-style inspector header: segmented pill tabs + Clear chat (Assistant tab only).
          57px incl. border so it ends on the same y as the sidebar and centre headers. */}
      <div className="flex h-[57px] shrink-0 items-center justify-between gap-2 border-b border-[#23232B] px-3 py-3">
        <Tabs
          variant="pill"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'assistant', label: 'Assistant' },
            { value: 'generate', label: 'Generate' },
            {
              value: 'image',
              label: (
                <span className="flex items-center gap-1.5">
                  Image
                  {/* an image is open in the centre viewer but this tab is not active */}
                  {viewing && tab !== 'image' && <span className="h-1.5 w-1.5 rounded-full bg-accent" title="An image is open" />}
                </span>
              ),
            },
          ]}
        />
        {tab === 'assistant' && !!msgCount && (
          <button
            type="button"
            title="Clear chat"
            aria-label="Clear chat"
            disabled={busy}
            onClick={() => void clearChat(projectId)}
            className="shrink-0 rounded-lg p-1.5 text-[#9C988D] transition-colors hover:bg-white/5 hover:text-[#ECEAE4] disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* kept mounted while other tabs are active so drafts and scroll position survive */}
      <div className={cx('min-h-0 flex-1 flex-col', tab === 'assistant' ? 'flex' : 'hidden')}>
        <ChatPanel project={project} hideHeader />
      </div>
      {tab === 'generate' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <GenSettingsInline project={project} />
        </div>
      )}
      {tab === 'image' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <ImageTools project={project} image={image} />
        </div>
      )}
    </div>
  );
}

const CHANGE_TOOLS: { id: ActionTab; label: string; icon: ReactNode }[] = [
  { id: 'edit', label: 'Edit / Inpaint', icon: <Brush size={13} /> },
  { id: 'img2img', label: 'img2img', icon: <Layers size={13} /> },
  { id: 'crop', label: 'Crop & resize', icon: <CropIcon size={13} /> },
  { id: 'animate', label: 'Animate', icon: <Film size={13} /> },
  { id: 'cutout', label: 'Remove background', icon: <Scissors size={13} /> },
  { id: 'upscale', label: 'Upscale', icon: <Maximize2 size={13} /> },
];

const EXTRACT_TOOLS: { id: ActionTab; label: string; icon: ReactNode; badge?: ReactNode }[] = [
  { id: 'character', label: 'Character', icon: <UserRound size={13} /> },
  { id: 'style', label: 'Style', icon: <Palette size={13} /> },
  { id: 'pose', label: 'Pose', icon: <Accessibility size={13} />, badge: <Badge tone="amber">beta</Badge> },
  { id: 'describe', label: 'Describe', icon: <FileText size={13} /> },
];

const TOOL_LABEL: Record<ActionTab, string> = {
  info: 'Info',
  edit: 'Edit / Inpaint',
  img2img: 'img2img',
  crop: 'Crop & resize',
  animate: 'Animate',
  cutout: 'Remove background',
  character: 'Character',
  style: 'Style',
  pose: 'Pose',
  describe: 'Describe',
  upscale: 'Upscale',
};

function ImageTools({ project, image }: { project: Project; image: ImageRecord | undefined }) {
  const { tab } = useTools();
  if (!image) return <p className="text-xs text-muted">Open an image in the gallery to edit it.</p>;
  // videos play in the centre viewer but have no image tools
  if (image.blob.type.startsWith('video/')) return <p className="text-xs text-muted">Tools are for images.</p>;
  return (
    <div className="space-y-4">
      <Section title="Change">
        <div className="grid grid-cols-2 gap-1.5">
          {CHANGE_TOOLS.map((t) => (
            <ToolButton key={t.id} {...t} />
          ))}
        </div>
      </Section>
      <Section title="Extract">
        <div className="grid grid-cols-2 gap-1.5">
          {EXTRACT_TOOLS.map((t) => (
            <ToolButton key={t.id} {...t} />
          ))}
        </div>
      </Section>
      {tab !== 'info' && (
        <Section title={TOOL_LABEL[tab]}>
          <ActionToolPanel project={project} image={image} tab={tab} />
        </Section>
      )}
      <Section title="Info">
        <InfoTab project={project} image={image} />
      </Section>
    </div>
  );
}

function ToolButton({ id, label, icon, badge }: { id: ActionTab; label: string; icon: ReactNode; badge?: ReactNode }) {
  const { tab, setTab } = useTools();
  const active = tab === id;
  return (
    <Button
      variant="secondary"
      size="sm"
      icon={icon}
      title={label}
      onClick={() => setTab(active ? 'info' : id)}
      className={cx('justify-start', active && 'border-accent bg-[#1F1A12] text-[#F6E8CC]')}
    >
      <span className="truncate">{label}</span>
      {badge}
    </Button>
  );
}
