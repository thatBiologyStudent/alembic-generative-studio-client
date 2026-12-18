import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Bug, ExternalLink, Github } from 'lucide-react';
import { isNative } from '../lib/native';
import { openExternal } from '../features/settings/AppUpdates';

export const DISCORD_INVITE = 'https://discord.gg/xmERHKqrb5';
export const ISSUES_PAGE = 'https://github.com/thatBiologyStudent/alembic-generative-studio-client/issues';

/** In the installed app, links open in the system browser instead of inside the WebView. */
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

interface PanelPos {
  left: number;
  top?: number;
  bottom?: number;
  maxHeight?: number;
}

/**
 * Discord and bug-report buttons with a small info panel.
 * `compact` renders icon-only ghost buttons (sidebar / phone footers).
 * `vertical` stacks the buttons (collapsed sidebar rail); the panel then opens to the
 * RIGHT of the buttons (clamped on-screen) instead of right-edge-aligned over them.
 * `buttonClassName` overrides the button classes (e.g. a fixed 36×36 slot in the rail).
 * `variant="footer"` renders Mezzanine's labelled footer row (Discord / Report a bug,
 * 11px, hover #15151B, open = #15151B bg); the panel still portals and places as now.
 * The panel is portaled to document.body (ancestors with transform/filter/backdrop-filter —
 * e.g. the settings Dialog — would otherwise break its fixed positioning) and placed before paint:
 * below the buttons when it fits, otherwise above; clamped horizontally to stay on screen;
 * maxHeight capped to the available space (the panel scrolls internally).
 * z-[60]: above the Dialog/Sheet overlays (z-50), below toasts (z-100).
 */
export function CommunityLinks({
  compact = false,
  vertical = false,
  buttonClassName,
  variant,
}: {
  compact?: boolean;
  vertical?: boolean;
  buttonClassName?: string;
  variant?: 'footer';
}) {
  const [open, setOpen] = useState<Panel>(null);
  const [pos, setPos] = useState<PanelPos>({ left: 12, top: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      // the panel is portaled, so clicks inside it must count as inside too
      if (rootRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    const onScroll = (e: Event) => {
      // scrolling inside the panel itself must not close it
      if (panelRef.current?.contains(e.target as Node)) return;
      setOpen(null);
    };
    const close = () => setOpen(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    const panel = panelRef.current;
    if (!root || !panel) return;
    const r = root.getBoundingClientRect();
    const margin = 8;
    const edge = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pw = panel.offsetWidth;
    const ph = panel.offsetHeight;
    const spaceBelow = vh - r.bottom - margin - edge;
    const spaceAbove = r.top - margin - edge;
    // open below when it fits (or has more room), otherwise above — footer buttons open upward
    const openUp = ph > spaceBelow && spaceAbove > spaceBelow;
    const avail = Math.max(openUp ? spaceAbove : spaceBelow, 120);
    // horizontal: right-edge-aligned with the buttons, clamped on screen (left >= edge);
    // vertical (left rail): to the right of the buttons so the panel never covers them
    const left = vertical
      ? Math.max(edge, Math.min(r.right + margin, vw - pw - edge))
      : Math.max(edge, Math.min(r.right - pw, vw - pw - edge));
    setPos(openUp ? { left, bottom: vh - r.top + margin, maxHeight: avail } : { left, top: r.bottom + margin, maxHeight: avail });
  }, [open, vertical]);

  const toggle = (panel: Exclude<Panel, null>) => setOpen((cur) => (cur === panel ? null : panel));
  const link = (href: string) => ({ href, target: '_blank', rel: 'noreferrer', onClick: onLinkClick });
  const btnCls = buttonClassName ? `btn-ghost ${buttonClassName}` : compact ? 'btn-ghost p-1.5' : 'btn';

  const panel = open ? (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={open === 'discord' ? 'Discord server' : 'Report a bug'}
      style={pos}
      className="card fixed z-[60] max-h-[calc(100vh-1.5rem)] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto p-3.5 shadow-xl shadow-black/50"
    >
      {open === 'discord' ? (
        <>
          <p className="text-sm font-semibold text-zinc-100">Join the Discord</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            One server for all my apps: news about new versions, help with setup, bug reports and feature ideas, and a place to show what you made.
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
  ) : null;

  if (variant === 'footer') {
    // Mezzanine footer row: labelled buttons, open state = #15151B bg + ink text
    const tabClass = (p: Exclude<Panel, null>) =>
      `flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] transition-colors hover:bg-[#15151B] hover:text-[#ECEAE4] ${
        open === p ? 'bg-[#15151B] text-[#ECEAE4]' : 'text-[#9C988D]'
      }`;
    return (
      <div ref={rootRef} className="relative flex gap-1">
        <button type="button" className={tabClass('discord')} onClick={() => toggle('discord')} aria-expanded={open === 'discord'} title="Join the Discord">
          <DiscordIcon size={14} className="shrink-0 text-[#8C96F5]" /> Discord
        </button>
        <button type="button" className={tabClass('bug')} onClick={() => toggle('bug')} aria-expanded={open === 'bug'} title="Report a bug">
          <Bug size={14} className="shrink-0 text-[#D99B3E]" /> Report a bug
        </button>
        {panel && createPortal(panel, document.body)}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={`relative flex ${vertical ? 'flex-col items-center gap-1' : 'items-center gap-2'}`}>
      <button
        className={btnCls}
        onClick={() => toggle('discord')}
        aria-expanded={open === 'discord'}
        title="Join the Discord"
      >
        <DiscordIcon className="text-[#8c96f5]" /> {!compact && <span className="hidden sm:inline">Discord</span>}
      </button>
      <button
        className={btnCls}
        onClick={() => toggle('bug')}
        aria-expanded={open === 'bug'}
        title="Report a bug"
      >
        <Bug size={15} className="text-accent2" /> {!compact && <span className="hidden sm:inline">Report a bug</span>}
      </button>
      {panel && createPortal(panel, document.body)}
    </div>
  );
}
