import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Archive, ArrowDownToLine, ArrowUpFromLine, Check, Download, Folder, HardDrive, Info, Plug, Sparkles, Trash2, Wifi, X, type LucideIcon } from 'lucide-react';
import { APP_VERSION } from '../../changelog';
import { db } from '../../db/schema';
import { checkProxy } from '../../lib/http';
import { BASE } from '../../lib/base';
import { isNative } from '../../lib/native';
import { canSync } from '../../sync/lan';
import { askConfirm } from '../../components/ConfirmDialog';
import { BackLink } from '../../components/BackLink';
import { CommunityLinks } from '../../components/CommunityLinks';
import { Button, Chip, Dialog, cx } from '../../ui';
import { useIsMobile } from '../../lib/useMobile';
import { ProvidersSection } from './ProvidersSection';
import { AgentPresetsSection } from './AgentPresetsSection';
import { AppUpdatesSection } from './AppUpdates';
import { BackupSection, NativeOutputSection, OutputSection } from './OutputAndBackup';
import { openSync } from '../sync/SyncDialog';
import { WhatsNewDialog } from '../shell/WhatsNew';

interface SectionDef {
  id: string;
  label: string;
  icon: LucideIcon;
  group: string;
  title: string;
  /** One-line muted hint under the title — only for sections without their own intro paragraph. */
  hint?: string;
}

/**
 * Settings sections. Client-only entries (Sync over Wi-Fi, App updates) are added
 * conditionally below — the web build never sees them.
 */
const syncSection: SectionDef = {
  id: 'sync',
  label: 'Sync over Wi-Fi',
  icon: Wifi,
  group: 'Your data',
  title: 'Sync over Wi-Fi',
  hint: 'Send projects, providers and settings between this app on your PC and on your phone with a short code.',
};
const updatesSection: SectionDef = {
  id: 'updates',
  label: 'App updates',
  icon: Download,
  group: 'App',
  title: 'App updates',
  hint: 'Install updates and see what is new.',
};

const SECTIONS: SectionDef[] = [
  { id: 'providers', label: 'Providers', icon: Plug, group: 'Models', title: 'Providers', hint: 'Add as many as you like; pick the chat and image model per project under the chat box.' },
  { id: 'presets', label: 'Assistant presets', icon: Sparkles, group: 'Models', title: 'Assistant presets', hint: 'Saved personas that replace the assistant’s built-in behaviour; activate one per project in the generation settings.' },
  // output / backup / data start with their own descriptive paragraph, so they get no header hint (no duplicate text)
  { id: 'output', label: 'Output folder', icon: Folder, group: 'Your data', title: 'Image output' },
  { id: 'backup', label: 'Backup & restore', icon: Archive, group: 'Your data', title: 'Backup & restore' },
  ...(canSync ? [syncSection] : []),
  { id: 'data', label: 'Local data', icon: HardDrive, group: 'Your data', title: 'Local data' },
  { id: 'about', label: 'About', icon: Info, group: 'App', title: 'About', hint: 'Where your keys live and how this app talks to providers.' },
  ...(isNative ? [updatesSection] : []),
];

const GROUPS = [...new Set(SECTIONS.map((s) => s.group))];

/**
 * Settings as a dialog over the current view (react-router background-location pattern).
 * Rendered by main.tsx when the path is /settings or /settings/:section.
 * Desktop: two-column panel. Phones: fullscreen with a horizontal chip nav.
 */
export function SettingsDialog() {
  const location = useLocation();
  const navigate = useNavigate();
  const { section } = useParams();
  const mobile = useIsMobile();
  const background = (location.state as { background?: unknown } | null)?.background;

  const [usage, setUsage] = useState<string>();
  const [proxyOk, setProxyOk] = useState<boolean>();
  useEffect(() => {
    checkProxy().then(setProxyOk);
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage !== undefined)
        setUsage(
          `${(e.usage / 1024 / 1024).toFixed(1)} MB used${e.quota ? ` of ~${(e.quota / 1024 / 1024 / 1024).toFixed(0)} GB ${isNative ? 'the app’s WebView allows (it grows with free disk space)' : 'available'}` : ''}`,
        );
    });
  }, []);

  const active = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const close = () => (background ? navigate(-1) : navigate('/'));
  const goSection = (id: string) => navigate(`/settings/${id}`, { replace: true, state: location.state });

  // phone chip nav: keep the active chip visible and hide the row's scrollbar
  const activeChipRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    activeChipRef.current?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [active.id]);

  const content = <SectionContent id={active.id} usage={usage} proxyOk={proxyOk} />;

  return (
    <Dialog
      open
      onClose={close}
      title="Settings"
      flush
      fullscreen={mobile}
      width={880}
      className={mobile ? undefined : 'flex h-[min(680px,88vh)] overflow-hidden'}
    >
      {mobile ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2">
            <h2 className="font-display text-xl text-[#ECEAE4]">Settings</h2>
            <Button variant="ghost" size="sm" iconOnly muteIcon icon={<X size={15} />} onClick={close} aria-label="Close" />
          </div>
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-3">
            {SECTIONS.map((s) => (
              <span key={s.id} ref={s.id === active.id ? activeChipRef : undefined} className="shrink-0">
                <Chip active={s.id === active.id} onClick={() => goSection(s.id)} icon={<s.icon size={12} />}>
                  {s.label}
                </Chip>
              </span>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
            <SectionHeader def={active} />
            {content}
          </div>
        </div>
      ) : (
        <>
          <nav className="flex w-[220px] shrink-0 flex-col overflow-y-auto border-r border-line bg-panel2 p-3.5">
            <div className="px-2 pt-1 pb-2 font-display text-xl text-[#ECEAE4]">Settings</div>
            {GROUPS.map((g) => (
              <div key={g} className="mt-3 first:mt-1">
                <div className="px-2 pb-1 text-[11px] font-medium text-[#9C988D]">{g}</div>
                {SECTIONS.filter((s) => s.group === g).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => goSection(s.id)}
                    className={cx(
                      'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors',
                      // Mezzanine selected row: amber border + dark amber fill + cream text.
                      // Inset ring instead of a real border so the row keeps its exact size.
                      s.id === active.id
                        ? 'bg-[#1F1A12] text-[#F6E8CC] shadow-[inset_0_0_0_1px_#D99B3E]'
                        : 'text-[#CFCBC0] hover:bg-[#16161B]',
                    )}
                  >
                    <s.icon size={15} className={s.id === active.id ? 'text-accent' : 'text-muted'} />
                    {s.label}
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex items-start justify-between gap-3 px-6 pt-5 pb-4">
              <SectionHeader def={active} />
              <Button variant="ghost" size="sm" iconOnly muteIcon icon={<X size={15} />} onClick={close} aria-label="Close" className="-mt-1 -mr-2 shrink-0" />
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{content}</div>
          </div>
        </>
      )}
    </Dialog>
  );
}

function SectionHeader({ def }: { def: SectionDef }) {
  return (
    <div className="min-w-0">
      <h2 className="font-display text-[22px] text-[#ECEAE4]">{def.title}</h2>
      {def.hint && <p className="mt-0.5 text-xs text-muted">{def.hint}</p>}
    </div>
  );
}

function SectionContent({ id, usage, proxyOk }: { id: string; usage?: string; proxyOk?: boolean }) {
  switch (id) {
    case 'providers':
      return <ProvidersSection />;
    case 'presets':
      return <AgentPresetsSection />;
    case 'sync':
      return <SyncSection />;
    case 'output':
      return isNative ? <NativeOutputSection /> : <OutputSection />;
    case 'backup':
      return <BackupSection />;
    case 'data':
      return <DataSection usage={usage} />;
    case 'about':
      return <AboutSection usage={usage} proxyOk={proxyOk} />;
    case 'updates':
      return <AppUpdatesSection />;
    default:
      return <ProvidersSection />;
  }
}

/** Client only: opens the Wi-Fi sync dialog (mounted once in main.tsx). */
function SyncSection() {
  return (
    <div className="text-sm">
      <p className="mb-4 text-xs text-muted">
        Works between the Windows app and the Android app on the same Wi-Fi. The PC shows a code, the other device enters it and finds the PC on your network.
        The data goes straight from one device to the other, encrypted with that code; no server is involved.
      </p>
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={() => openSync('send')}>
          <ArrowUpFromLine size={14} /> Send from this device
        </button>
        <button className="btn" onClick={() => openSync('receive')}>
          <ArrowDownToLine size={14} /> Receive on this device
        </button>
      </div>
    </div>
  );
}

function DataSection({ usage }: { usage?: string }) {
  return (
    <div className="text-sm">
      <p className="mb-3 text-muted">{usage ?? 'Storage usage unavailable.'}</p>
      <button
        className="btn text-red-400"
        onClick={async () => {
          if (!(await askConfirm('Delete ALL projects, images, chats and providers from this ' + (isNative ? 'app' : 'browser') + '? This cannot be undone.', 'Delete all'))) return;
          await db.delete();
          location.href = BASE;
        }}
      >
        <Trash2 size={15} /> Delete all local data
      </button>
    </div>
  );
}

function AboutSection({ usage, proxyOk }: { usage?: string; proxyOk?: boolean }) {
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  return (
    <div className="space-y-4 text-sm">
      <div className="rounded-xl border border-line bg-[#16161B] p-4 text-[#CFCBC0]">
        <div className="mb-1 flex items-center gap-1.5 font-medium text-[#ECEAE4]">
          <Check size={15} className="text-accent" /> {isNative ? 'Keys are stored on this device' : 'Keys never leave your browser'}
        </div>
        {isNative
          ? 'Alembic sends provider requests directly from this device.'
          : `API keys and all projects are stored in this browser's IndexedDB. Requests go directly from this page to each provider — or, for providers with “Route through proxy” on, via this app’s own server${proxyOk === false ? ' (not available on this host)' : ''}.`}
      </div>
      <p className="text-xs text-muted">{usage ?? 'Storage usage unavailable.'}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[11px] text-[#706D64]">Alembic v{APP_VERSION}</span>
        <Button variant="secondary" size="sm" icon={<Sparkles size={13} />} onClick={() => setWhatsNewOpen(true)}>
          What&apos;s new
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <CommunityLinks />
        {!isNative && <BackLink compact />}
      </div>
      <WhatsNewDialog open={whatsNewOpen} onClose={() => setWhatsNewOpen(false)} />
    </div>
  );
}
