import { useState } from 'react';
import { ArrowLeftRight, Plus, Upload } from 'lucide-react';
import { Button } from '../../ui';
import { useCreateProject, useProjectImport } from '../projects/shared';
import { ProjectRows, ProjectSearch, useFilteredProjects } from '../projects/ProjectRows';
import { openSync } from '../sync/SyncDialog';
import { canSync } from '../../sync/lan';
import { SidebarFooter } from './SidebarFooter';

/** Phone "Projects" tab pane: new/import buttons, search, project rows, pinned footer.
 *  Tapping a row opens that project. */
export function ProjectsPane({ activeId }: { activeId?: string }) {
  const [query, setQuery] = useState('');
  const shown = useFilteredProjects(query);
  const { open: openCreate, dialog: createDialog } = useCreateProject();
  const { input: importInput, open: openImport } = useProjectImport();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col p-3">
        <div className="flex shrink-0 gap-2 pb-3">
          <Button variant="primary" size="sm" className="flex-1" icon={<Plus size={13} />} onClick={openCreate}>
            New project
          </Button>
          <Button variant="secondary" size="sm" className="flex-1" icon={<Upload size={13} />} onClick={openImport}>
            Import
          </Button>
          {canSync && (
            <Button variant="secondary" size="sm" className="flex-1" icon={<ArrowLeftRight size={13} />} onClick={() => openSync('send')} title="Sync over Wi-Fi">
              Sync
            </Button>
          )}
        </div>
        {importInput}
        <div className="shrink-0 pb-2">
          <ProjectSearch query={query} onChange={setQuery} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ProjectRows projects={shown} activeId={activeId} query={query} />
        </div>
      </div>
      <SidebarFooter settingsRow />
      {createDialog}
    </div>
  );
}
