import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Settings, Sparkles } from 'lucide-react';
import { APP_VERSION } from '../../changelog';
import { safeGet, safeSet } from '../../lib/storage';
import { CommunityLinks } from '../../components/CommunityLinks';
import { InstallButton } from '../../components/Pwa';
import { BackLink } from '../../components/BackLink';
import { isNative } from '../../lib/native';
import { WhatsNewDialog } from './WhatsNew';

const SEEN_KEY = 'whatsNewSeen';

/**
 * Pinned footer shared by the desktop Sidebar (expanded) and the phone Projects pane.
 * Mezzanine footer: What's new row (amber Sparkles, unseen dot, version right-aligned),
 * then the labelled Discord / Report-a-bug row (CommunityLinks variant="footer").
 * Settings lives in the centre header on desktop; phones get a Settings row here
 * (`settingsRow`) since their top bar has none. The install button stays when offered.
 * `rail` renders the icon-only stacked variant for the collapsed desktop sidebar.
 */
export function SidebarFooter({ rail = false, settingsRow = false }: { rail?: boolean; settingsRow?: boolean }) {
  const location = useLocation();
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  // read on every render: any interaction that marks the version seen re-renders soon after
  const seen = safeGet(SEEN_KEY) === APP_VERSION;

  useEffect(() => {
    if (whatsNewOpen) safeSet(SEEN_KEY, APP_VERSION);
  }, [whatsNewOpen]);

  const openWhatsNew = () => {
    safeSet(SEEN_KEY, APP_VERSION);
    setWhatsNewOpen(true);
  };

  if (rail)
    // every slot is 36×36 (h-9 w-9); .btn-ghost already centres its content (inline-flex items-center justify-center)
    return (
      <div className="flex shrink-0 flex-col items-center gap-1 border-t border-line pt-2">
        <button type="button" title="What's new" aria-label="What's new" onClick={openWhatsNew} className="btn-ghost relative h-9 w-9">
          <Sparkles size={16} className="text-accent2" />
          {!seen && <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-accent" title="New since your last visit" />}
        </button>
        <Link to="/settings" state={{ background: location }} title="Settings" aria-label="Settings" className="btn-ghost h-9 w-9">
          <Settings size={16} />
        </Link>
        <CommunityLinks compact vertical buttonClassName="h-9 w-9" />
        <WhatsNewDialog open={whatsNewOpen} onClose={() => setWhatsNewOpen(false)} />
      </div>
    );

  // Mezzanine footer row style (What's new / phone Settings)
  const rowClass =
    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-[#9C988D] transition-colors hover:bg-[#15151B] hover:text-[#ECEAE4]';

  return (
    <div className="shrink-0 border-t border-[#23232B] px-2.5 py-1.5">
      {!isNative && <InstallButton />}
      <button type="button" className={rowClass} onClick={openWhatsNew}>
        <span className="relative">
          <Sparkles className="h-3.5 w-3.5 text-[#D99B3E]" />
          {!seen && <span className="absolute -top-1 -right-1 h-1.5 w-1.5 rounded-full bg-[#E5AA50]" title="New since your last visit" />}
        </span>
        <span>What&apos;s new</span>
        <span className="ml-auto text-[#706D64] tabular-nums">v{APP_VERSION}</span>
      </button>
      {settingsRow && (
        <Link to="/settings" state={{ background: location }} className={rowClass}>
          <Settings className="h-3.5 w-3.5 text-[#D99B3E]" />
          <span>Settings</span>
        </Link>
      )}
      <CommunityLinks variant="footer" />
      {!isNative && <BackLink compact />}
      <WhatsNewDialog open={whatsNewOpen} onClose={() => setWhatsNewOpen(false)} />
    </div>
  );
}
