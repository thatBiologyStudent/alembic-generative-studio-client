import { Folder, Images, SlidersHorizontal, Sparkles, type LucideIcon } from 'lucide-react';
import { useUI, type PhoneTab } from '../../store/ui';
import { cx } from '../../ui';

interface TabDef {
  id: PhoneTab;
  label: string;
  icon: LucideIcon;
}

const TABS: TabDef[] = [
  { id: 'images', label: 'Images', icon: Images },
  { id: 'assistant', label: 'Assistant', icon: Sparkles },
  { id: 'generate', label: 'Generate', icon: SlidersHorizontal },
  { id: 'projects', label: 'Projects', icon: Folder },
];

/** Phone bottom tab bar for the project screen: Images · Assistant · Generate · Projects.
 *  Part of the flex column (not fixed over content); tab is stored per project in the ui store. */
export function PhoneTabs({ projectId, imageCount }: { projectId: string; imageCount?: number }) {
  const tab = useUI((s) => s.phoneTab[projectId] ?? 'assistant');
  const busy = useUI((s) => !!s.busy[projectId]);
  const setTab = (t: PhoneTab) => useUI.getState().setPhoneTab(projectId, t);

  // border-box: h-14 alone would let pb-[env(safe-area-inset-bottom)] eat into the 56px
  // on gesture-bar devices — grow the box by the inset so the icons keep their full height
  return (
    <nav className="flex h-[calc(3.5rem+env(safe-area-inset-bottom))] min-h-14 shrink-0 items-stretch border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]">
      {TABS.map((t) => {
        const active = tab === t.id;
        return (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cx('flex flex-1 flex-col items-center justify-center gap-0.5', active ? 'text-accent' : 'text-[#706D64]')}
            aria-current={active ? 'page' : undefined}
          >
            <span className="relative">
              <t.icon size={18} />
              {t.id === 'images' && !!imageCount && (
                <span className="absolute -top-1.5 -right-2.5 rounded-full border border-line bg-panel2 px-1 font-mono text-[9px] leading-tight text-muted">
                  {imageCount}
                </span>
              )}
              {t.id === 'assistant' && busy && <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-accent" title="The assistant is working" />}
            </span>
            <span className={cx('text-[10.5px]', active ? 'text-[#E5AB52]' : 'text-[#706D64]')}>{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
