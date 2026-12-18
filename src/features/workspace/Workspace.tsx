import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft } from 'lucide-react';
import { db } from '../../db/schema';
import { ChatPanel } from '../chat/ChatPanel';
import { DockedComposer } from '../chat/DockedComposer';
import { Gallery } from '../gallery/Gallery';
import { Viewer } from '../viewer/Viewer';
import { useUI } from '../../store/ui';
import { ProjectBar } from './ProjectBar';
import { GenSettingsBody } from './GenSettings';
import { useIsMobile } from '../../lib/useMobile';
import { PhoneTabs } from '../shell/PhoneTabs';
import { ProjectsPane } from '../shell/ProjectsPane';
import { cx } from '../../ui';

export function Workspace() {
  const { id = '' } = useParams();
  const project = useLiveQuery(() => db.projects.get(id), [id], null);
  const viewing = useUI((s) => s.viewing[id]);
  const mobile = useIsMobile();
  const tab = useUI((s) => s.phoneTab[id] ?? 'assistant');
  const imageCount = useLiveQuery(() => db.images.where('projectId').equals(id).count(), [id]);
  // on phones, opening an image (e.g. tapping a thumbnail in chat) switches to the Images tab
  useEffect(() => {
    if (viewing) useUI.getState().setPhoneTab(id, 'images');
  }, [viewing, id]);

  if (project === null) return null; // loading
  if (!project)
    return (
      <div className="p-10 text-center">
        <p className="mb-4 text-muted">Project not found.</p>
        <Link to="/" className="btn">
          <ArrowLeft size={15} /> Back to projects
        </Link>
      </div>
    );

  if (mobile)
    return (
      <div className="flex h-full flex-col">
        <ProjectBar project={project} />
        {/* all four panes stay mounted (hidden with CSS) so chat scroll, drafts and gallery scroll survive switching */}
        <div className={cx('min-h-0 flex-1 flex-col', tab === 'images' ? 'flex' : 'hidden')}>
          {viewing ? (
            <Viewer project={project} imageId={viewing} />
          ) : (
            <>
              <div className="min-h-0 flex-1">
                <Gallery project={project} />
              </div>
              {/* docked composer above the tab bar while no image is open (shares the chat draft + send path) */}
              <DockedComposer project={project} />
            </>
          )}
        </div>
        <div className={cx('min-h-0 flex-1 flex-col', tab === 'assistant' ? 'flex' : 'hidden')}>
          <ChatPanel project={project} />
        </div>
        <div className={cx('min-h-0 flex-1 flex-col overflow-y-auto p-4', tab === 'generate' ? 'flex' : 'hidden')}>
          <GenSettingsBody project={project} sections />
        </div>
        <div className={cx('min-h-0 flex-1 flex-col', tab === 'projects' ? 'flex' : 'hidden')}>
          <ProjectsPane activeId={id} />
        </div>
        <PhoneTabs projectId={id} imageCount={imageCount} />
      </div>
    );

  // desktop: the centre column only — chat lives in the inspector's Assistant tab,
  // the image tools in its Image tab, generation settings in its Generate tab
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ProjectBar project={project} />
      <div className="min-h-0 flex-1">{viewing ? <Viewer project={project} imageId={viewing} /> : <Gallery project={project} />}</div>
    </div>
  );
}
