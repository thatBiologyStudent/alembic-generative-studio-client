import { useEffect, useRef } from 'react';
import { ArrowUp } from 'lucide-react';
import type { Project } from '../../db/schema';
import { ratioLabel } from '../../lib/size';
import { useUI } from '../../store/ui';
import { Button, Chip } from '../../ui';
import { useSendMessage } from './useSendMessage';

/**
 * Phone docked composer on the Images pane (only while no image is open): one rounded field row
 * with an auto-growing textarea (max 3 lines), an aspect/count chip that switches to the Generate
 * tab, and a round primary send button. Shares the draft and the send path with the chat composer
 * (useSendMessage), so typing in either shows in both and sending uses the chat's mode/settings.
 */
export function DockedComposer({ project }: { project: Project }) {
  const { send, busy, draft, setText, attachments } = useSendMessage(project);
  const ta = useRef<HTMLTextAreaElement>(null);

  // auto-grow, capped at 3 lines (~76px with padding)
  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 76) + 'px';
  }, [draft]);

  const d = project.defaults;
  return (
    <div className="shrink-0 border-t border-line bg-panel p-2">
      <div className="flex items-end gap-2 rounded-xl border border-[#2A2A34] bg-[#0E0E12] p-1.5">
        <textarea
          ref={ta}
          rows={1}
          value={draft}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder="Describe an image…"
          className="max-h-[76px] min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-[#706D64]"
        />
        <Chip
          onClick={() => useUI.getState().setPhoneTab(project.id, 'generate')}
          title="Aspect ratio and image count — tap for generation settings"
          className="mb-0.5 shrink-0"
        >
          {ratioLabel(d.width, d.height)} ×{d.count}
        </Chip>
        <Button
          variant="primary"
          size="sm"
          iconOnly
          round
          icon={<ArrowUp size={16} />}
          className="mb-0.5"
          disabled={!!busy || (!draft.trim() && !attachments.length)}
          onClick={() => void send()}
          title={busy ? 'The assistant is working — stop it from the Assistant tab' : 'Send (Enter)'}
          aria-label="Send"
        />
      </div>
    </div>
  );
}
