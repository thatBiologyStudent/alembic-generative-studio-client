import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeftRight, Plus, Settings, Upload } from 'lucide-react';
import { CommunityLinks } from '../../components/CommunityLinks';
import { openSync } from '../sync/SyncDialog';
import { canSync } from '../../sync/lan';
import { db } from '../../db/schema';
import { asset } from '../../lib/base';
import { isNative } from '../../lib/native';
import { BackLink } from '../../components/BackLink';
import { InstallButton } from '../../components/Pwa';
import { useCreateProject, useProjectImport } from './shared';
import { ProjectRows, ProjectSearch, useFilteredProjects } from './ProjectRows';

/** Phone home screen (desktop uses the shell's sidebar + Welcome instead).
 *  Brand header on top, then the same search + row list as the Projects tab pane. */
export function ProjectList() {
  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().toArray(), []);
  const location = useLocation();
  const [query, setQuery] = useState('');
  const shown = useFilteredProjects(query);
  const { open: openCreate, dialog: createDialog } = useCreateProject();
  const { input: importInput, open: openImport } = useProjectImport();

  return (
    <div className="min-h-full">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#212129] bg-[#0F0F13] px-4 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          {!isNative && <BackLink compact />}
          <img src={asset('logo.webp')} alt="" className="h-10 w-10" />
          <div>
            <h1 className="text-base leading-tight whitespace-nowrap">
              <span className="font-display font-semibold">Alembic</span> <span className="font-normal text-muted">Generative Studio</span>
            </h1>
            <p className="hidden text-xs text-muted sm:block">
              {isNative ? 'Local projects and media' : 'Bring your own keys · everything stays in this browser'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {importInput}
          <button className="btn" onClick={openImport}>
            <Upload size={15} /> Import
          </button>
          {!isNative && <InstallButton />}
          {canSync && (
            <button className="btn" onClick={() => openSync('send')} title="Send to or receive from your PC or phone over Wi-Fi">
              <ArrowLeftRight size={15} /> Sync
            </button>
          )}
          <CommunityLinks />
          <Link to="/settings" state={{ background: location }} className="btn">
            <Settings size={15} /> Providers
          </Link>
          <button className="btn-primary" onClick={openCreate}>
            <Plus size={15} /> New project
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-4">
        {projects && projects.length === 0 ? (
          <div className="mx-auto mt-20 max-w-md text-center">
            <img src={asset('logo.webp')} alt="" className="mx-auto mb-4 h-24 w-24" />
            <h2 className="mb-1 text-lg font-semibold">No projects yet</h2>
            <p className="mb-5 text-sm text-muted">
              A project holds a chat, its images and generation settings. Offline demo connections are set up so you can try it right away;
              add your own OpenAI, Claude, Ollama, A1111, SD.Next or ComfyUI in Settings → Providers.
            </p>

            <button className="btn-primary" onClick={openCreate}>
              <Plus size={15} /> Create your first project
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-xl">
            <ProjectSearch query={query} onChange={setQuery} />
            <div className="mt-2">
              <ProjectRows projects={shown} query={query} />
            </div>
          </div>
        )}
      </main>

      {createDialog}
    </div>
  );
}
