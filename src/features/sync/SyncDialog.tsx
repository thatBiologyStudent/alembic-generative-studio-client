import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownToLine, ArrowUpFromLine, CheckCircle2, Copy, Laptop, RefreshCw, ShieldCheck, Smartphone, Wifi, XCircle } from 'lucide-react';
import { create } from 'zustand';
import { db } from '../../db/schema';
import { Spinner } from '../../components/common';
import { Dialog } from '../../ui';
import { isNativeMac } from '../../lib/native';
import { canHost, cleanCode, formatCode, SyncHost, SyncJoiner, type HostMode, type SyncState } from '../../sync/lan';
import type { ExportSelection, RestoreReport } from '../../db/backup';

type Tab = 'send' | 'receive';

/** Opens the sync dialog from anywhere (header button, settings page). */
export const useSyncDialog = create<{ open?: Tab }>(() => ({}));
export const openSync = (tab: Tab) => useSyncDialog.setState({ open: tab });

/** Mounted once in main.tsx. */
export function SyncDialogHost() {
  const { open } = useSyncDialog();
  if (!open) return null;
  return <SyncDialog initialTab={open} onClose={() => useSyncDialog.setState({ open: undefined })} />;
}

const mb = (n: number) => (n / 1024 / 1024).toFixed(n > 100 * 1024 * 1024 ? 0 : 1) + ' MB';
const active = (s: SyncState) => !['idle', 'done', 'error'].includes(s.phase);

function SyncDialog({ initialTab, onClose }: { initialTab: Tab; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open title="Sync over Wi-Fi" onClose={onClose} width={600}>
      <div className="mb-4 flex gap-1 rounded-lg border border-line p-1 text-sm">
        {(
          [
            ['send', 'Send from this device', ArrowUpFromLine],
            ['receive', 'Receive on this device', ArrowDownToLine],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            disabled={busy}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 disabled:opacity-50 ${tab === id ? 'bg-[#D99B3E]/15 text-[#E5AB52]' : 'text-[#9C988D] hover:text-[#ECEAE4]'}`}
            onClick={() => setTab(id)}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>
      {tab === 'send' ? <SendPane onBusy={setBusy} /> : <ReceivePane onBusy={setBusy} />}
      <p className="mt-4 text-[11px] leading-relaxed text-muted">
        Works between the Windows app and the Android app on the same Wi-Fi. The PC shows a code, the other device enters it and finds the PC on
        your network. The data goes straight from one device to the other, encrypted with that code; no server is involved.
      </p>
    </Dialog>
  );
}

/** Runs one SyncHost or SyncJoiner and mirrors its state. */
function useSync() {
  const [state, setState] = useState<SyncState>({ phase: 'idle' });
  const ref = useRef<SyncHost | SyncJoiner>();
  const host = (mode: HostMode) => {
    ref.current?.cancel();
    const h = new SyncHost(mode, (s) => setState({ ...s }));
    ref.current = h;
    return h;
  };
  const join = (hostMode: HostMode) => {
    ref.current?.cancel();
    const j = new SyncJoiner(hostMode, (s) => setState({ ...s }));
    ref.current = j;
    return j;
  };
  const reset = () => {
    ref.current?.cancel();
    ref.current = undefined;
    setState({ phase: 'idle' });
  };
  useEffect(() => () => ref.current?.cancel(), []);
  return { state, host, join, reset, hosting: () => ref.current instanceof SyncHost };
}

function SendPane({ onBusy }: { onBusy: (b: boolean) => void }) {
  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().toArray(), []);
  const providers = useLiveQuery(() => db.connections.count(), []);
  const [allProjects, setAllProjects] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sendProjects, setSendProjects] = useState(true);
  const [sendProviders, setSendProviders] = useState(true);
  const [sendSettings, setSendSettings] = useState(true);
  const [keys, setKeys] = useState(false);
  const [askCode, setAskCode] = useState(false);
  const sync = useSync();
  const { state } = sync;
  useEffect(() => onBusy(active(state)), [state, onBusy]);

  const projectIds = !sendProjects ? [] : allProjects ? ('all' as const) : [...picked];
  const projectCount = !sendProjects ? 0 : allProjects ? projects?.length ?? 0 : picked.size;
  const nothing = projectCount === 0 && !sendProviders && !sendSettings;
  const sel: ExportSelection = { projectIds, providers: sendProviders, settings: sendSettings, includeKeys: sendProviders && keys };
  const counts = { projects: projectCount, providers: sendProviders ? providers ?? 0 : 0 };

  if (state.phase === 'idle' && askCode)
    return (
      <CodeForm
        intro={
          <>
            On the PC open <b className="text-zinc-200">Sync → Receive on this device → Show a code</b>, then enter that code here.
          </>
        }
        submitLabel="Find the PC and send"
        onBack={() => setAskCode(false)}
        onSubmit={(code, address) => void sync.join('receive').run(code, address, sel, counts)}
      />
    );

  if (state.phase === 'idle')
    return (
      <div className="space-y-2 text-sm">
        <div className="label">What to send</div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={sendProjects} onChange={(e) => setSendProjects(e.target.checked)} />
          Projects with chats and images
          {sendProjects && (
            <select className="input ml-auto w-auto py-0.5 text-xs" value={allProjects ? 'all' : 'pick'} onChange={(e) => setAllProjects(e.target.value === 'all')}>
              <option value="all">all ({projects?.length ?? 0})</option>
              <option value="pick">choose…</option>
            </select>
          )}
        </label>
        {sendProjects && !allProjects && (
          <div className="ml-6 max-h-40 space-y-1 overflow-auto rounded-lg border border-line p-2">
            {projects?.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={picked.has(p.id)}
                  onChange={(e) =>
                    setPicked((s) => {
                      const n = new Set(s);
                      if (e.target.checked) n.add(p.id);
                      else n.delete(p.id);
                      return n;
                    })
                  }
                />
                {p.name}
              </label>
            ))}
            {!projects?.length && <div className="text-xs text-muted">No projects yet.</div>}
          </div>
        )}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={sendProviders} onChange={(e) => setSendProviders(e.target.checked)} />
          Providers ({providers ?? 0})
        </label>
        {sendProviders && (
          <label className="ml-6 flex items-center gap-2 text-xs text-zinc-300">
            <input type="checkbox" checked={keys} onChange={(e) => setKeys(e.target.checked)} />
            Include API keys
            <span className="text-muted">— only do this between your own devices</span>
          </label>
        )}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={sendSettings} onChange={(e) => setSendSettings(e.target.checked)} />
          Settings
          <span className="text-xs text-muted">(favourite models, last used models, image output, …)</span>
        </label>
        <div className="flex justify-end pt-2">
          {canHost ? (
            <button className="btn-primary" disabled={nothing} onClick={() => void sync.host('send').start(sel, counts)}>
              Create code
            </button>
          ) : (
            <button className="btn-primary" disabled={nothing} onClick={() => setAskCode(true)}>
              <Laptop size={14} /> Send to my PC
            </button>
          )}
        </div>
      </div>
    );

  return <Running state={state} hostMode="send" hosting={sync.hosting()} onReset={sync.reset} onRestart={() => void sync.host('send').start(sel, counts)} />;
}

function ReceivePane({ onBusy }: { onBusy: (b: boolean) => void }) {
  const sync = useSync();
  const { state } = sync;
  useEffect(() => onBusy(active(state)), [state, onBusy]);

  if (state.phase === 'idle')
    return (
      <div className="space-y-4">
        <CodeForm
          intro={
            <>
              On the {canHost ? 'other PC' : 'PC'} open <b className="text-zinc-200">Sync → Send from this device</b>, choose what to send and create a
              code. Enter it here.
            </>
          }
          submitLabel="Find the PC and receive"
          onSubmit={(code, address) => void sync.join('send').run(code, address)}
        />
        {canHost && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
            <Smartphone size={15} className="shrink-0" />
            <span className="mr-auto">Receiving from your phone? Show a code here and enter it on the phone.</span>
            <button className="btn" onClick={() => void sync.host('receive').start()}>
              Show a code
            </button>
          </div>
        )}
      </div>
    );

  return <Running state={state} hostMode="receive" hosting={sync.hosting()} onReset={sync.reset} onRestart={() => void sync.host('receive').start()} />;
}

/** Code (and optional address) entry on the device that joins. */
function CodeForm({
  intro,
  submitLabel,
  onSubmit,
  onBack,
}: {
  intro: ReactNode;
  submitLabel: string;
  onSubmit: (code: string, address?: string) => void;
  onBack?: () => void;
}) {
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [showAddress, setShowAddress] = useState(false);
  const clean = cleanCode(code);
  return (
    <form
      className="space-y-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean.length === 6) onSubmit(clean, showAddress ? address : undefined);
      }}
    >
      <p className="text-muted">{intro}</p>
      <input
        autoFocus
        inputMode="numeric"
        className="input text-center font-mono text-2xl tracking-[0.3em]"
        placeholder="123 456"
        maxLength={7}
        value={code}
        onChange={(e) => setCode(formatCode(cleanCode(e.target.value)))}
      />
      {showAddress ? (
        <input
          className="input font-mono text-sm"
          placeholder="PC address, e.g. 192.168.1.20"
          value={address}
          onChange={(e) => setAddress(e.target.value.trim())}
        />
      ) : (
        <button type="button" className="text-xs text-muted underline hover:text-zinc-200" onClick={() => setShowAddress(true)}>
          The PC isn't found? Enter its address instead
        </button>
      )}
      <div className="flex justify-end gap-2">
        {onBack && (
          <button type="button" className="btn" onClick={onBack}>
            Back
          </button>
        )}
        <button className="btn-primary" disabled={clean.length !== 6 || (showAddress && !address)}>
          <Wifi size={14} /> {submitLabel}
        </button>
      </div>
    </form>
  );
}

/** Everything after the first button: code, searching, progress, result. */
function Running({
  state,
  hostMode,
  hosting,
  onReset,
  onRestart,
}: {
  state: SyncState;
  hostMode: HostMode;
  hosting: boolean;
  onReset: () => void;
  onRestart: () => void;
}) {
  const thisSends = hosting ? hostMode === 'send' : hostMode === 'receive';
  return (
    <div className="space-y-3 text-sm">
      {state.phase === 'packing' && <Progress label="Packing projects" done={state.progress?.done ?? 0} total={state.progress?.total ?? 1} unit="count" />}
      {state.phase === 'waiting' && state.code && <CodeDisplay state={state} hostMode={hostMode} onRestart={onRestart} />}
      {state.phase === 'searching' && <Line busy text="Looking for the PC on this Wi-Fi…" />}
      {state.phase === 'connected' && <Connected name={state.peerName} />}
      {state.phase === 'transferring' && (
        <>
          {state.peerName && <Connected name={state.peerName} />}
          {state.summary && !thisSends && (
            <p className="text-xs text-muted">
              Receiving {state.summary.projects} project(s){state.summary.providers ? `, ${state.summary.providers} provider(s)` : ''}
              {state.summary.keys ? ' with API keys' : ''}
              {state.summary.settings ? ', settings' : ''}.
            </p>
          )}
          <Progress label={thisSends ? 'Sending' : 'Receiving'} done={state.progress?.done ?? 0} total={state.progress?.total ?? 1} />
        </>
      )}
      {state.phase === 'importing' && <Line busy text={thisSends ? 'The other device is importing…' : 'Importing…'} />}
      {state.phase === 'done' && <Done report={state.report} sent={thisSends} />}
      {state.phase === 'error' && <ErrorLine text={state.error!} />}
      {active(state) && !['transferring', 'importing'].includes(state.phase) && (
        <div className="flex justify-end">
          <button className="btn" onClick={onReset}>
            Cancel
          </button>
        </div>
      )}
      {(state.phase === 'done' || state.phase === 'error') && (
        <div className="flex justify-end">
          <button className="btn" onClick={onReset}>
            <RefreshCw size={14} /> Start over
          </button>
        </div>
      )}
    </div>
  );
}

function CodeDisplay({ state, hostMode, onRestart }: { state: SyncState; hostMode: HostMode; onRestart: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.round((state.expiresAt! - now) / 1000));
  const code = formatCode(state.code!);
  return (
    <div className="space-y-3">
      <div className="text-xs text-muted">Code for the other device</div>
      <div className="flex items-center gap-2">
        <span className="font-mono text-4xl font-semibold tracking-[0.15em] whitespace-nowrap select-all">{code}</span>
        <button className="btn-ghost" title="Copy code" onClick={() => void navigator.clipboard?.writeText(state.code!)}>
          <Copy size={14} />
        </button>
      </div>
      <p className="text-xs leading-relaxed text-muted">
        On your phone (or another PC), in Alembic: <b className="text-zinc-300">Sync → {hostMode === 'send' ? 'Receive on this device' : 'Send from this device'}</b>{' '}
        and enter this code. Both devices must be on the same Wi-Fi. Keep this window open.
      </p>
      {!!state.addresses?.length && (
        <p className="text-xs text-muted">
          This PC's address, if the phone doesn't find it: <span className="font-mono text-zinc-300">{state.addresses.join(', ')}</span>
        </p>
      )}
      <p className="text-xs text-muted">
        {isNativeMac
          ? "If macOS asks whether Alembic may find devices on your local network or accept incoming connections, allow it; otherwise the phone can't reach this Mac."
          : "If Windows asks whether Alembic may use private networks, allow it; otherwise the phone can't reach this PC."}
      </p>
      {left > 0 ? (
        <div className="flex items-center gap-2 text-xs text-muted">
          <Spinner size={12} /> Waiting for the other device · code expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </div>
      ) : (
        <div className="flex items-center gap-3 text-xs text-amber-200">
          The code has expired.
          <button className="btn py-1 text-xs" onClick={onRestart}>
            <RefreshCw size={12} /> New code
          </button>
        </div>
      )}
    </div>
  );
}

function Connected({ name }: { name?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-[#6BC28B]/40 bg-[#6BC28B]/10 p-3 text-[#6BC28B]">
      <ShieldCheck size={18} className="mt-0.5 shrink-0" />
      <div className="text-sm">Connected{name ? ` to the ${name}` : ''}, encrypted with the code.</div>
    </div>
  );
}

function Progress({ label, done, total, unit = 'bytes' }: { label: string; done: number; total: number; unit?: 'bytes' | 'count' }) {
  const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100));
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-muted">
        <span>{label}…</span>
        <span>{unit === 'bytes' ? `${mb(done)} / ${mb(total)}` : `${done} / ${total}`}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-panel2">
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Line({ text, busy }: { text: string; busy?: boolean }) {
  return (
    <div className="flex items-center gap-2 text-sm text-zinc-300">
      {busy && <Spinner size={14} />} {text}
    </div>
  );
}

function ErrorLine({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-[#E06B78]/40 bg-[#E06B78]/10 p-3 text-sm text-[#E06B78]">
      <XCircle size={16} className="mt-0.5 shrink-0" /> {text}
    </div>
  );
}

function Done({ report, sent }: { report?: RestoreReport; sent?: boolean }) {
  if (!report) return <Line text="Done." />;
  const parts = [
    report.projectsAdded && `${report.projectsAdded} project(s) added`,
    report.projectsUpdated.length && `${report.projectsUpdated.length} updated (${report.projectsUpdated.join(', ')})`,
    report.projectsSkipped.length && `${report.projectsSkipped.length} already up to date`,
    report.providersAdded && `${report.providersAdded} provider(s) added`,
    report.providersUpdated && `${report.providersUpdated} provider(s) updated`,
    report.settingsApplied && 'settings applied',
  ].filter(Boolean);
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2 rounded-lg border border-[#6BC28B]/40 bg-[#6BC28B]/10 p-3 text-sm text-[#6BC28B]">
        <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
        <span>
          {sent ? 'Sent. On the other device: ' : 'Done: '}
          {parts.length ? parts.join(', ') : 'nothing new'}.
          {report.keysIncluded ? ' API keys included.' : ''}
        </span>
      </div>
      {!sent && report.settingsApplied > 0 && (
        <button className="btn" onClick={() => location.reload()}>
          <RefreshCw size={14} /> Reload to apply settings
        </button>
      )}
    </div>
  );
}
