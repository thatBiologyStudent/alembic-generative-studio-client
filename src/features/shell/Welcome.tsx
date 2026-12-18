import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Upload } from 'lucide-react';
import { db } from '../../db/schema';
import { asset } from '../../lib/base';
import { isNative } from '../../lib/native';
import { Button } from '../../ui';
import { ProjectCard, useCreateProject, useProjectImport } from '../projects/shared';
import { HeaderSettingsButton } from './HeaderSettingsButton';

/** Desktop centre column when no project is open: 57px header (Settings), brand, actions, recent projects (or the empty state). */
export function Welcome() {
  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().toArray(), []);
  const { open: openCreate, dialog: createDialog } = useCreateProject();
  const { input: importInput, open: openImport } = useProjectImport();
  const recent = projects?.slice(0, 6);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* centre header with no project open: left stays empty (the centred brand block below is the
          title — moving it here would duplicate it), Settings on the right; same 57px bar as ProjectBar */}
      <header className="flex h-[57px] shrink-0 items-center justify-end border-b border-[#212129] bg-[#0F0F13] px-5">
        <HeaderSettingsButton />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center px-6 py-10">
          <img src={asset('logo.webp')} alt="" className="h-22 w-22" />
          <h1 className="mt-3 font-display text-[34px] font-semibold">Alembic</h1>
          <p className="mt-1 text-sm text-muted">{isNative ? 'Local projects and media' : 'Bring your own keys · everything stays in this browser'}</p>
          <div className="mt-5 flex items-center gap-2">
            <Button variant="primary" icon={<Plus size={14} />} onClick={openCreate}>
              New project
            </Button>
            <Button variant="secondary" icon={<Upload size={14} />} onClick={openImport}>
              Import
            </Button>
          </div>
          {importInput}

          {projects && projects.length === 0 ? (
            <div className="mt-10 max-w-md text-center">
              <h2 className="mb-1 text-lg font-semibold">No projects yet</h2>
              <p className="text-sm text-muted">
                A project holds a chat, its images and generation settings. Offline demo connections are set up so you can try it right away;
                add your own OpenAI, Claude, Ollama, A1111, SD.Next or ComfyUI in Settings → Providers.
              </p>
            </div>
          ) : (
            !!recent?.length && (
              <div className="mt-10 w-full">
                <div className="mb-3 text-[11px] font-medium text-[#9C988D]">Recent</div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
                  {recent.map((p) => (
                    <ProjectCard key={p.id} project={p} />
                  ))}
                </div>
              </div>
            )
          )}
        </div>
      </div>
      {createDialog}
    </div>
  );
}
