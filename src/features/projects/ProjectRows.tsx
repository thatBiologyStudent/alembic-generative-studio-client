import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, ImageIcon, MoreHorizontal, Pencil, Search, Trash2 } from 'lucide-react';
import { db, type Project } from '../../db/schema';
import { useBlobUrl } from '../../components/common';
import { Button, cx } from '../../ui';
import { imageCountLabel, useProjectActions } from './shared';

/** Projects ordered by last update, filtered by name (case-insensitive). */
export function useFilteredProjects(query: string): Project[] | undefined {
  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().toArray(), []);
  const q = query.trim().toLowerCase();
  return projects?.filter((p) => !q || p.name.toLowerCase().includes(q));
}

/** Search input for project lists (Mezzanine field style). */
export function ProjectSearch({ query, onChange }: { query: string; onChange: (q: string) => void }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#706D64]" />
      <input
        className="w-full rounded-lg border border-[#24242E] bg-[#141419] py-1.5 pr-3 pl-8 text-xs text-[#ECEAE4] placeholder:text-[#706D64] focus:border-[#D99B3E]/70 focus:outline-none"
        placeholder="Search projects"
        value={query}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/** Scrollable-list content: project rows + empty text. Consumers own the scroll container. */
export function ProjectRows({ projects, activeId, query }: { projects: Project[] | undefined; activeId?: string; query: string }) {
  return (
    <>
      {projects?.map((p) => <ProjectRow key={p.id} project={p} active={p.id === activeId} />)}
      {projects && projects.length === 0 && (
        <p className="px-2 py-3 text-xs text-muted">{query.trim() ? 'No projects match your search.' : 'No projects yet.'}</p>
      )}
    </>
  );
}

/** One project row: 34px cover thumb, name, "N images · date", hover "…" menu (rename/export/delete). */
export function ProjectRow({ project, active }: { project: Project; active: boolean }) {
  const cover = useLiveQuery(() => (project.coverImageId ? db.images.get(project.coverImageId) : undefined), [project.coverImageId]);
  const count = useLiveQuery(() => db.images.where('projectId').equals(project.id).count(), [project.id]);
  const url = useBlobUrl(cover?.thumb);
  const [menu, setMenu] = useState(false);
  const { setRenaming, renameDialog, exportZip, remove } = useProjectActions(project);

  return (
    <div className="group relative">
      <Link
        to={`/p/${project.id}`}
        className={cx(
          'flex items-center gap-2 rounded-lg py-1.5 pr-7 pl-2 transition-colors',
          active ? 'bg-[#1F1A12] shadow-[inset_2px_0_0_#D99B3E]' : 'hover:bg-panel2',
        )}
      >
        <div className="h-[34px] w-[34px] shrink-0 overflow-hidden rounded-lg bg-panel2">
          {url ? (
            <img src={url} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-zinc-600">
              <ImageIcon size={16} />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] text-[#ECEAE4]">{project.name}</div>
          <div className="truncate text-[11px] text-[#706D64]">
            {imageCountLabel(count ?? 0)} · {new Date(project.updatedAt).toLocaleDateString()}
          </div>
        </div>
      </Link>
      <button
        className={cx(
          'absolute top-1/2 right-1 -translate-y-1/2 rounded-md p-1 text-muted transition hover:bg-panel2 hover:text-[#ECEAE4]',
          'touch-show opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
          menu && 'opacity-100',
        )}
        onClick={() => setMenu((m) => !m)}
        aria-label="Project menu"
      >
        <MoreHorizontal size={15} />
      </button>
      {menu && (
        <div
          className="absolute top-full right-0 z-20 mt-0.5 w-40 rounded-lg border border-line bg-panel2 p-1 shadow-xl"
          onMouseLeave={() => setMenu(false)}
        >
          <Button variant="ghost" size="sm" className="w-full justify-start" icon={<Pencil size={13} />} onClick={() => (setRenaming(true), setMenu(false))}>
            Rename
          </Button>
          <Button variant="ghost" size="sm" className="w-full justify-start" icon={<Download size={13} />} onClick={() => (setMenu(false), void exportZip())}>
            Export .zip
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-crimson"
            icon={<Trash2 size={13} />}
            muteIcon
            onClick={() => (setMenu(false), void remove())}
          >
            Delete
          </Button>
        </div>
      )}
      {renameDialog}
    </div>
  );
}
