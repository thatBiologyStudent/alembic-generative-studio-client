import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Bug, ExternalLink, Github } from 'lucide-react';
import { isNative } from '../lib/native';
import { openExternal } from '../features/settings/AppUpdates';

export const DISCORD_INVITE = 'https://discord.gg/xmERHKqrb5';
export const ISSUES_PAGE = 'https://github.com/thatBiologyStudent/alembic-generative-studio-client/issues';

/** In the installed app, links open in the system browser instead of inside the app window. */
const onLinkClick = (e: ReactMouseEvent<HTMLAnchorElement>) => {
  if (!isNative) return;
  e.preventDefault();
  void openExternal(e.currentTarget.href);
};

/** lucide-react has no brand icons, so the Discord mark is drawn here. */
function DiscordIcon({ size = 15, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.44.86-.61 1.25a18.3 18.3 0 0 0-5.49 0 12.6 12.6 0 0 0-.62-1.25.08.08 0 0 0-.08-.04 19.7 19.7 0 0 0-4.89 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-1.99a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13l.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01l.37.29a.08.08 0 0 1-.01.13 12.3 12.3 0 0 1-1.87.89.08.08 0 0 0-.04.11c.36.7.77 1.36 1.23 1.99a.08.08 0 0 0 .08.03 19.8 19.8 0 0 0 6-3.03.08.08 0 0 0 .03-.05c.5-5.18-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.09-2.16-2.42s.96-2.42 2.16-2.42c1.21 0 2.18 1.1 2.16 2.42 0 1.33-.96 2.42-2.16 2.42Zm7.98 0c-1.18 0-2.16-1.09-2.16-2.42s.96-2.42 2.16-2.42c1.21 0 2.18 1.1 2.16 2.42 0 1.33-.95 2.42-2.16 2.42Z" />
    </svg>
  );
}

type Panel = 'discord' | 'bug' | null;

const linkClass =
  'flex items-start gap-2.5 rounded-lg border border-line bg-panel2 px-3 py-2 text-left transition hover:border-accent/60 hover:bg-zinc-800';

/** Discord and bug-report buttons for the project list header, each with a small panel below it. */
export function CommunityLinks() {
  const [open, setOpen] = useState<Panel>(null);
  /** The panel is placed against the window, under the buttons, so it never runs off a narrow screen. */
  const [pos, setPos] = useState({ top: 0, right: 0 });
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    const close = () => setOpen(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (panel: Exclude<Panel, null>) => {
    const r = rootRef.current?.getBoundingClientRect();
    if (r) {
      const width = Math.min(288, window.innerWidth - 24); // w-72, or the screen less its margins
      const right = Math.min(Math.max(12, window.innerWidth - r.right), window.innerWidth - 12 - width);
      setPos({ top: r.bottom + 8, right });
    }
    setOpen((cur) => (cur === panel ? null : panel));
  };
  const link = (href: string) => ({ href, target: '_blank', rel: 'noreferrer', onClick: onLinkClick });

  return (
    <div ref={rootRef} className="relative flex items-center gap-2">
      <button className="btn" onClick={() => toggle('discord')} aria-expanded={open === 'discord'} title="Join the Discord">
        <DiscordIcon className="text-[#8c96f5]" /> <span className="hidden sm:inline">Discord</span>
      </button>
      <button className="btn" onClick={() => toggle('bug')} aria-expanded={open === 'bug'} title="Report a bug">
        <Bug size={15} className="text-accent2" /> <span className="hidden sm:inline">Report a bug</span>
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={open === 'discord' ? 'Discord server' : 'Report a bug'}
          style={pos}
          className="card fixed z-40 w-72 max-w-[calc(100vw-1.5rem)] p-3.5 shadow-xl shadow-black/50"
        >
          {open === 'discord' ? (
            <>
              <p className="text-sm font-semibold text-zinc-100">Join the Discord</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                One server for all my apps: news about new versions, help with setup, bug reports and feature ideas, and a place to
                show what you made.
              </p>
              <a {...link(DISCORD_INVITE)} className={`${linkClass} mt-3 items-center`}>
                <DiscordIcon size={16} className="shrink-0 text-[#8c96f5]" />
                <span className="text-sm text-zinc-100">Open the invite</span>
                <ExternalLink size={12} className="ml-auto text-muted" />
              </a>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-zinc-100">Report a bug</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">Say what you did, what happened and what you expected.</p>
              <div className="mt-3 space-y-1.5">
                <a {...link(ISSUES_PAGE)} className={linkClass}>
                  <Github size={16} className="mt-0.5 shrink-0 text-zinc-100" />
                  <span>
                    <span className="block text-sm text-zinc-100">GitHub issues</span>
                    <span className="block text-xs text-muted">Needs a GitHub account</span>
                  </span>
                </a>
                <a {...link(DISCORD_INVITE)} className={linkClass}>
                  <DiscordIcon size={16} className="mt-0.5 shrink-0 text-[#8c96f5]" />
                  <span>
                    <span className="block text-sm text-zinc-100">Discord</span>
                    <span className="block text-xs text-muted">Post in the bug-reports forum, and ask follow-up questions there</span>
                  </span>
                </a>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
