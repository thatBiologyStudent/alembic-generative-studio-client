import { runAgent, runDirect } from '../../agent/runAgent';
import type { Project } from '../../db/schema';
import { safeGet } from '../../lib/storage';
import { useUI } from '../../store/ui';

const EMPTY: string[] = [];

/**
 * The send path shared by the chat Composer and the phone docked composer.
 * The draft text lives in the ui store (drafts[projectId]), so every composer instance stays in
 * sync. Mode / batch / attach-as are persisted to localStorage by the chat composer on every
 * change, so reading them at send time means every instance sends with the chat composer's
 * current settings (model pickers resolve from the project inside runAgent/runDirect).
 */
export function useSendMessage(project: Project) {
  const busy = useUI((s) => s.busy[project.id]);
  const attachments = useUI((s) => s.attachments[project.id] ?? EMPTY);
  const draft = useUI((s) => s.drafts[project.id] ?? '');

  const setText = (text: string) => useUI.getState().setDraft(project.id, text);

  const send = async () => {
    // read fresh state at send time (a keystroke and Enter can land in the same tick)
    const s = useUI.getState();
    const t = (s.drafts[project.id] ?? '').trim();
    const running = s.busy[project.id];
    const imgs0 = s.attachments[project.id] ?? EMPTY;
    const poseId = s.poses[project.id];
    if (running || (!t && !imgs0.length)) return;
    const mode = (safeGet('composerMode') as 'agent' | 'direct' | null) || 'agent';
    const batch = safeGet('composerBatch') === '1';
    const attachAs = safeGet('composerAttachAs') === 'reference' ? 'reference' : 'edit';
    if (mode === 'direct' && !t) return s.toast('Write a prompt for direct generation.', 'info');
    s.setDraft(project.id, '');
    const imgs = [...imgs0];
    s.clearAttachments(project.id);
    const refs = attachAs === 'reference' && imgs.length > 0;
    if (mode === 'agent') await runAgent(project.id, t, imgs, refs, poseId);
    else await runDirect(project.id, t, imgs, batch, refs, poseId);
  };

  return { send, busy, draft, setText, attachments };
}
