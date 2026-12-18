import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Image as ImageIcon, ArrowLeftRight, PanelLeftClose, Plus, Settings, Upload } from 'lucide-react';
import { asset } from '../../lib/base';
import { db, type Project } from '../../db/schema';
import { useBlobUrl } from '../../components/common';
import { Button, cx } from '../../ui';
import { useCreateProject, useProjectImport } from '../projects/shared';
import { ProjectRows, ProjectSearch, useFilteredProjects } from '../projects/ProjectRows';
import { openSync } from '../sync/SyncDialog';
import { canSync } from '../../sync/lan';
import { SidebarFooter } from './SidebarFooter';

/**
 * Desktop projects sidebar (Mezzanine look): brand, new/import/providers + search, project list, pinned footer.
 * Collapsed (AppShell state, Ctrl+B): a 56px rail — logo (click expands), New project,
 * project cover thumbnails, and an icon-only footer.
 *
 * Alignment contract: the sidebar header row, the rail logo row, the centre ProjectBar
 * header and the inspector header are all exactly 57px tall including their border-b,
 * so all four borders sit on the same y. Panel colours (Mezzanine): sidebar/rail
 * #101014, centre header #0F0F13, centre content #0B0B0D (body), inspector #101014.
 */
export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const [query, setQuery] = useState('');
  // collapsed: the rail shows all projects (the search box is hidden, so ignore its query)
  const shown = useFilteredProjects(collapsed ? '' : query);
  const { id } = useParams();
  const nav = useNavigate();
  const location = useLocation();
  // settings opens as a dialog over the current view (background-location pattern)
  const settingsState = { background: location };
  const { open: openCreate, dialog: createDialog } = useCreateProject();
  const { input: importInput, open: openImport } = useProjectImport();

  return (
    <aside
      className={cx(
        'flex h-full shrink-0 flex-col border-r border-[#23232B] bg-[#101014] transition-[width] duration-150',
        collapsed ? 'w-14' : 'w-[276px]',
      )}
    >
      {collapsed ? (
        <>
          {/* logo row: 57px incl. border, matching the other headers; logo mark centred in a 36px slot (click expands) */}
          <div className="flex h-[57px] shrink-0 items-center justify-center border-b border-[#23232B]">
            <button
              type="button"
              title="Expand sidebar (Ctrl+B)"
              aria-label="Expand sidebar"
              onClick={onToggle}
              className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-panel2 focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
            >
              <img src={asset('logo.webp')} alt="" className="h-7 w-auto" />
            </button>
          </div>
          {/* New project + covers: one flow, 8px gaps, same 10px top padding as the expanded content */}
          <div className="no-scrollbar flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto px-2 pt-2.5 pb-2">
            {/* 36×36 amber slot — plain button with the kit primary variant's exact classes
                (the kit Button's iconOnly sizes are fixed at 28/32px) */}
            <button
              type="button"
              title="New project"
              aria-label="New project"
              onClick={openCreate}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-[#1A1208] transition-colors hover:bg-accent2 focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
            >
              <Plus size={16} />
            </button>
            {canSync && (
              <button
                type="button"
                title="Sync over Wi-Fi"
                aria-label="Sync over Wi-Fi"
                onClick={() => openSync('send')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#2A2A34] bg-[#17171D] text-accent transition-colors hover:bg-[#202028] focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
              >
                <ArrowLeftRight size={16} />
              </button>
            )}
            {shown?.map((p) => <RailProjectThumb key={p.id} project={p} active={p.id === id} />)}
          </div>
          {/* same footer wrapper as before; the rail keeps its icon stack */}
          <div className="shrink-0 px-2.5 pb-2.5">
            <SidebarFooter rail />
          </div>
        </>
      ) : (
        <>
          {/* brand row: 57px incl. border (py-3.5 around the 28px logo), matching the centre + inspector headers */}
          <div className="flex h-[57px] shrink-0 items-center gap-2.5 border-b border-[#23232B] px-4">
            <img src={asset('logo.webp')} alt="" className="h-7 w-auto" />
            <span className="font-display text-lg font-semibold tracking-tight">Alembic</span>
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              icon={<PanelLeftClose size={15} />}
              title="Collapse sidebar (Ctrl+B)"
              aria-label="Collapse sidebar"
              onClick={onToggle}
              className="ml-auto"
            />
          </div>

          {/* actions block (Mezzanine): New project, Import/Providers, search */}
          <div className="space-y-2.5 border-b border-[#23232B] px-3.5 py-3">
            <button
              type="button"
              onClick={openCreate}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#D99B3E] px-3 py-2 text-xs font-semibold text-[#0B0B0D] transition-colors hover:bg-[#E5AB52] focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
            >
              <Plus className="h-3.5 w-3.5" /> New project
            </button>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={openImport}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2A2A34] bg-[#17171D] px-2 py-1.5 text-xs font-medium text-[#CFCBC0] transition-colors hover:bg-[#202028] hover:text-[#ECEAE4] focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
              >
                <Upload className="h-3.5 w-3.5 text-accent" /> Import
              </button>
              <button
                type="button"
                onClick={() => nav('/settings', { state: settingsState })}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2A2A34] bg-[#17171D] px-2 py-1.5 text-xs font-medium text-[#CFCBC0] transition-colors hover:bg-[#202028] hover:text-[#ECEAE4] focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
              >
                <Settings className="h-3.5 w-3.5 text-accent" /> Providers
              </button>
            </div>
            {canSync && (
              <button
                type="button"
                onClick={() => openSync('send')}
                title="Sync over Wi-Fi: send to or receive from your PC or phone"
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2A2A34] bg-[#17171D] px-2 py-1.5 text-xs font-medium text-[#CFCBC0] transition-colors hover:bg-[#202028] hover:text-[#ECEAE4] focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-accent" /> Sync
              </button>
            )}
            {importInput}
            <ProjectSearch query={query} onChange={setQuery} />
          </div>

          {/* list block (Mezzanine): label row + scrollable rows */}
          <div className="flex min-h-0 flex-1 flex-col px-2.5 py-2.5">
            <div className="mb-1.5 flex shrink-0 items-center justify-between px-1.5">
              <span className="text-[11px] font-medium text-[#9C988D]">Projects</span>
              <span className="font-mono text-[11px] text-[#706D64] tabular-nums">{shown?.length ?? 0}</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <ProjectRows projects={shown} activeId={id} query={query} />
            </div>
          </div>

          <SidebarFooter />
        </>
      )}
      {createDialog}
    </aside>
  );
}

/**
 * Collapsed-rail project entry: 36×36 cover thumbnail, click navigates.
 * Active/inactive keep the same outer size — the ring is an inset overlay span,
 * never an outer ring that would grow the slot.
 */
function RailProjectThumb({ project, active }: { project: Project; active: boolean }) {
  const cover = useLiveQuery(() => (project.coverImageId ? db.images.get(project.coverImageId) : undefined), [project.coverImageId]);
  const url = useBlobUrl(cover?.thumb);
  return (
    <Link to={`/p/${project.id}`} title={project.name} className="group relative block h-9 w-9 shrink-0 overflow-hidden rounded-lg">
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-panel2 text-zinc-600">
          <ImageIcon size={15} />
        </div>
      )}
      <span
        className={cx(
          'pointer-events-none absolute inset-0 rounded-lg transition-shadow',
          active ? 'ring-2 ring-inset ring-accent' : 'ring-1 ring-inset ring-line group-hover:ring-zinc-500',
        )}
      />
    </Link>
  );
}
