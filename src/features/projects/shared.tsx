import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, ImageIcon, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { db, type Project } from '../../db/schema';
import { createProject, deleteProject, exportProject, importProject, updateProject } from '../../db/repo';
import { protectStorage, restoreAll } from '../../db/backup';
import { Modal, useBlobUrl } from '../../components/common';
import { downloadBlob } from '../../lib/image';
import { errMsg } from '../../lib/http';
import { useUI } from '../../store/ui';
import { askConfirm } from '../../components/ConfirmDialog';

/** Name prompt used for creating and renaming projects. */
export function NameDialog({ title, initial, onClose, onSave }: { title: string; initial: string; onClose: () => void; onSave: (n: string) => any }) {
  const [name, setName] = useState(initial);
  return (
    <Modal title={title} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await onSave(name);
          onClose();
        }}
      >
        <input autoFocus className="input mb-4" placeholder="e.g. Fantasy character sheet" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}

/** New-project flow shared by the sidebar, the welcome screen and the (phone) project list.
 *  Call `open()` from a button and render `dialog` somewhere in the tree. */
export function useCreateProject() {
  const [creating, setCreating] = useState(false);
  const nav = useNavigate();
  const dialog = creating ? (
    <NameDialog
      title="New project"
      initial=""
      onClose={() => setCreating(false)}
      onSave={async (name) => {
        void protectStorage(); // ask the browser to keep this site's data (silent in Chrome/Edge; Firefox may ask)
        const p = await createProject(name);
        nav(`/p/${p.id}`);
      }}
    />
  ) : null;
  return { open: () => setCreating(true), dialog };
}

/** Import flow (accepts single-project exports and full backups) shared by the same three places.
 *  Render `input` once and call `open()` from a button. */
export function useProjectImport() {
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useUI((s) => s.toast);

  const onImport = async (f?: File) => {
    if (!f) return;
    try {
      // accepts single-project exports and full backups
      try {
        const r = await restoreAll(f);
        toast(`Restored ${r.projectsAdded} project(s) and ${r.providersAdded + r.providersUpdated} provider(s) from the backup`, 'success');
      } catch (e) {
        if (!/single-project export/.test(errMsg(e))) throw e;
        const p = await importProject(f);
        toast(`Imported "${p.name}"`, 'success');
      }
    } catch (e) {
      toast(errMsg(e));
    }
  };

  const input = (
    <input
      ref={fileRef}
      type="file"
      accept=".zip"
      className="hidden"
      onChange={(e) => (onImport(e.target.files?.[0]), (e.target.value = ''))}
    />
  );
  return { input, open: () => fileRef.current?.click() };
}

/** Per-project actions (rename / export .zip / delete) shared by the project cards and the sidebar rows.
 *  Render `renameDialog` in the tree; call the handlers from menu items. */
export function useProjectActions(project: Project) {
  const toast = useUI((s) => s.toast);
  const [renaming, setRenaming] = useState(false);

  const renameDialog = renaming ? (
    <NameDialog
      title="Rename project"
      initial={project.name}
      onClose={() => setRenaming(false)}
      onSave={(name) => updateProject(project.id, { name })}
    />
  ) : null;

  const exportZip = async () => {
    try {
      downloadBlob(await exportProject(project.id), `${project.name.replace(/[^\w-]+/g, '_')}.zip`);
    } catch (e) {
      toast(errMsg(e));
    }
  };

  const remove = async () => {
    if (await askConfirm(`Delete "${project.name}" and all its images? This cannot be undone.`)) await deleteProject(project.id);
  };

  return { setRenaming, renameDialog, exportZip, remove };
}

/** "1 image" / "N images" for project sub-lines. */
export function imageCountLabel(n: number): string {
  return `${n} ${n === 1 ? 'image' : 'images'}`;
}

/** Project card: 4:3 cover, name, image count, and a hover menu with rename/export/delete. */
export function ProjectCard({ project }: { project: Project }) {
  const cover = useLiveQuery(() => (project.coverImageId ? db.images.get(project.coverImageId) : undefined), [project.coverImageId]);
  const count = useLiveQuery(() => db.images.where('projectId').equals(project.id).count(), [project.id]);
  const url = useBlobUrl(cover?.thumb);
  const [menu, setMenu] = useState(false);
  const { setRenaming, renameDialog, exportZip, remove } = useProjectActions(project);

  return (
    <div className="group card relative overflow-hidden transition hover:border-zinc-600">
      <Link to={`/p/${project.id}`} className="block">
        <div className="checker aspect-[4/3] w-full overflow-hidden">
          {url ? (
            <img src={url} alt="" className="h-full w-full object-cover transition group-hover:scale-[1.02]" />
          ) : (
            <div className="flex h-full items-center justify-center text-zinc-600">
              <ImageIcon size={36} />
            </div>
          )}
        </div>
        <div className="p-3">
          <div className="truncate text-sm font-medium">{project.name}</div>
          <div className="text-xs text-muted">
            {imageCountLabel(count ?? 0)} · {new Date(project.updatedAt).toLocaleDateString()}
          </div>
        </div>
      </Link>
      <button
        className="absolute top-2 right-2 rounded-md bg-black/60 p-1 touch-show opacity-0 transition group-hover:opacity-100"
        onClick={() => setMenu((m) => !m)}
        aria-label="Project menu"
      >
        <MoreVertical size={16} />
      </button>
      {menu && (
        <div className="absolute top-9 right-2 z-10 w-40 rounded-lg border border-line bg-panel2 p-1 shadow-xl" onMouseLeave={() => setMenu(false)}>
          <button className="btn-ghost w-full justify-start" onClick={() => (setRenaming(true), setMenu(false))}>
            <Pencil size={14} /> Rename
          </button>
          <button className="btn-ghost w-full justify-start" onClick={() => (setMenu(false), void exportZip())}>
            <Download size={14} /> Export .zip
          </button>
          <button className="btn-ghost w-full justify-start text-red-400" onClick={() => (setMenu(false), void remove())}>
            <Trash2 size={14} /> Delete
          </button>
        </div>
      )}
      {renameDialog}
    </div>
  );
}
