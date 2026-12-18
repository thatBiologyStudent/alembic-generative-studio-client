import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Image as ImageIcon } from 'lucide-react';
import { db, type Project } from '../../db/schema';
import { exportProject, updateProject } from '../../db/repo';
import { downloadBlob } from '../../lib/image';
import { errMsg } from '../../lib/http';
import { useUI } from '../../store/ui';
import { BackLink } from '../../components/BackLink';
import { useIsMobile } from '../../lib/useMobile';
import { useBlobUrl } from '../../components/common';
import { Button } from '../../ui';
import { imageCountLabel } from '../projects/shared';
import { HeaderSettingsButton, headerBtn } from '../shell/HeaderSettingsButton';

export function ProjectBar({ project }: { project: Project }) {
  const mobile = useIsMobile();
  const toast = useUI((s) => s.toast);
  const imageCount = useLiveQuery(() => db.images.where('projectId').equals(project.id).count(), [project.id]);

  const exportZip = async () => {
    try {
      downloadBlob(await exportProject(project.id), `${project.name.replace(/[^\w-]+/g, '_')}.zip`);
    } catch (e) {
      toast(errMsg(e));
    }
  };

  // desktop: the centre header — cover, name + model/size line, Export, Settings.
  // 57px incl. border so it ends on the same y as the sidebar and inspector headers.
  // (Mezzanine's py-2.5 is omitted: our two-line title block needs the height.)
  if (!mobile) {
    const meta = [project.llmModel, project.imageModel, `${project.defaults.width}×${project.defaults.height}`].filter(Boolean).join(' · ');
    return (
      <header className="flex h-[57px] shrink-0 items-center gap-3 border-b border-[#212129] bg-[#0F0F13] px-5">
        <CoverThumb project={project} />
        <div className="min-w-0 flex-1">
          <NameInput
            project={project}
            className="w-full max-w-72 rounded bg-transparent px-1 py-0.5 font-display text-[17px] font-semibold outline-none focus:bg-bg"
          />
          {!!meta && <div className="truncate px-1 font-mono text-[10.5px] text-[#706D64]">{meta}</div>}
        </div>
        <button type="button" className={headerBtn} onClick={() => void exportZip()} title="Export project (.zip)">
          <Download className="h-3.5 w-3.5 text-[#D99B3E]" /> Export
        </button>
        <HeaderSettingsButton />
      </header>
    );
  }

  // phone: cover, editable name + "<imageModel> · N images" line, Export.
  // No back arrow (the Projects tab replaces it); Settings lives in the Projects tab footer,
  // generation settings in the Generate tab.
  const meta = [project.imageModel, imageCountLabel(imageCount ?? 0)].filter(Boolean).join(' · ');
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-[#212129] bg-[#0F0F13] px-3">
      <CoverThumb project={project} />
      <div className="min-w-0 flex-1">
        <NameInput
          project={project}
          className="w-full rounded bg-transparent px-1 py-0 font-display text-[15px] font-semibold outline-none focus:bg-bg"
        />
        {!!meta && <div className="truncate px-1 font-mono text-[10px] text-[#706D64]">{meta}</div>}
      </div>
      <BackLink compact />
      <Button variant="ghost" size="sm" iconOnly icon={<Download size={15} />} title="Export project (.zip)" aria-label="Export project" onClick={() => void exportZip()} />
    </header>
  );
}

/** The project name input (rename on blur / Enter), shared by the phone and desktop bars. */
function NameInput({ project, className }: { project: Project; className?: string }) {
  const [name, setName] = useState(project.name);
  useEffect(() => setName(project.name), [project.name]);
  return (
    <input
      className={className}
      value={name}
      onChange={(e) => setName(e.target.value)}
      onBlur={() => name.trim() && name !== project.name && updateProject(project.id, { name: name.trim() })}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** 28px project cover: the cover image, else the latest image, else a placeholder. */
function CoverThumb({ project }: { project: Project }) {
  const cover = useLiveQuery(async () => {
    if (project.coverImageId) return db.images.get(project.coverImageId);
    return db.images.where('[projectId+createdAt]').between([project.id, 0], [project.id, Infinity]).reverse().first();
  }, [project.id, project.coverImageId]);
  const url = useBlobUrl(cover?.thumb);
  return (
    <div className="h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-line bg-panel2">
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full items-center justify-center text-zinc-600">
          <ImageIcon size={14} />
        </div>
      )}
    </div>
  );
}
