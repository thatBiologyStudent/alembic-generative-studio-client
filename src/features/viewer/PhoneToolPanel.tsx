import { useEffect, useState, type ReactNode } from 'react';
import { Accessibility, Brush, Crop as CropIcon, FileText, Film, Info, Layers, Maximize2, Palette, Scissors, UserRound } from 'lucide-react';
import type { ImageRecord, Project } from '../../db/schema';
import { Badge, Chip } from '../../ui';
import { ActionToolPanel, type ActionTab } from './ActionsPanel';
import { useTools } from './ToolsContext';

const TOOLS: { id: ActionTab; label: string; icon: ReactNode; badge?: ReactNode }[] = [
  { id: 'edit', label: 'Edit', icon: <Brush size={12} /> },
  { id: 'img2img', label: 'img2img', icon: <Layers size={12} /> },
  { id: 'crop', label: 'Crop', icon: <CropIcon size={12} /> },
  { id: 'animate', label: 'Animate', icon: <Film size={12} /> },
  { id: 'cutout', label: 'Cut out', icon: <Scissors size={12} /> },
  { id: 'upscale', label: 'Upscale', icon: <Maximize2 size={12} /> },
  { id: 'character', label: 'Character', icon: <UserRound size={12} /> },
  { id: 'style', label: 'Style', icon: <Palette size={12} /> },
  { id: 'pose', label: 'Pose', icon: <Accessibility size={12} />, badge: <Badge tone="amber">beta</Badge> },
  { id: 'describe', label: 'Describe', icon: <FileText size={12} /> },
  { id: 'info', label: 'Info', icon: <Info size={12} /> },
];

/**
 * Phone image tools: a docked panel under the image (NOT a modal — the image above stays
 * paintable/draggable). Grab handle + horizontal no-scrollbar chip row; expands to the
 * selected tool's panel (max 45vh, scrollable). Collapsed by default when opening an image
 * unless a tool was already selected (sprite openFor → cutout expands via the tab effect).
 */
export function PhoneToolPanel({ project, image, imageId }: { project: Project; image: ImageRecord; imageId: string }) {
  const { tab, setTab } = useTools();
  const [expanded, setExpanded] = useState(tab !== 'info');

  // opening another image: expanded only if a tool was already selected
  useEffect(() => {
    setExpanded(tab !== 'info');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageId]);
  // selecting a tool (chip tap, or sprite openFor → cutout) expands the panel
  useEffect(() => {
    if (tab !== 'info') setExpanded(true);
  }, [tab]);

  const select = (id: ActionTab) => {
    if (id === tab && expanded) {
      // tapping the active chip again: deselect and collapse
      setTab('info');
      setExpanded(false);
    } else {
      setTab(id);
      setExpanded(true);
    }
  };

  const toggleHandle = () => {
    if (expanded) {
      setTab('info');
      setExpanded(false);
    } else {
      setExpanded(true);
    }
  };

  return (
    <div className="shrink-0 rounded-t-2xl border-t border-line bg-panel">
      <button className="flex w-full justify-center py-2" onClick={toggleHandle} aria-label={expanded ? 'Collapse tool panel' : 'Expand tool panel'}>
        <span className="h-1 w-10 rounded-full bg-[#363642]" />
      </button>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pb-2">
        {TOOLS.map((t) => (
          <Chip key={t.id} active={expanded && tab === t.id} onClick={() => select(t.id)} icon={t.icon}>
            {t.label}
            {t.badge}
          </Chip>
        ))}
      </div>
      {expanded && (
        <div className="max-h-[45vh] overflow-y-auto border-t border-line px-3 py-3">
          <ActionToolPanel project={project} image={image} tab={tab} />
        </div>
      )}
    </div>
  );
}
