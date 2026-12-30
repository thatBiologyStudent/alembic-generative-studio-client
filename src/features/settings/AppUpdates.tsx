import { useEffect, useState } from 'react';
import { Download, ExternalLink, RefreshCw } from 'lucide-react';
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { isNativeDesktop, isNativeMac } from '../../lib/native';
import { Spinner } from '../../components/common';
import { useUI } from '../../store/ui';

export const RELEASES_URL = 'https://github.com/thatBiologyStudent/alembic-generative-studio-client/releases';
const REPO_URL = 'https://github.com/thatBiologyStudent/alembic-generative-studio-client';
/** Obtainium's add-app link; the https redirect opens Obtainium when it is installed */
const OBTAINIUM_URL = `https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/${REPO_URL}`;

/** Opens a link in the system browser (or the app that handles it). */
export const openExternal = (url: string) => invoke('open_external', { url });

type UpdateState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'none' }
  | { kind: 'manual' }
  | { kind: 'available'; version: string; notes?: string; install: () => Promise<void> }
  | { kind: 'installing'; progress?: number }
  | { kind: 'error'; message: string };

async function checkForUpdate(setState: (s: UpdateState) => void, quiet = false) {
  if (!quiet) setState({ kind: 'checking' });
  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    if (!update) return setState({ kind: quiet ? 'idle' : 'none' });
    setState({
      kind: 'available',
      version: update.version,
      notes: update.body ?? undefined,
      install: async () => {
        let total = 0;
        let done = 0;
        setState({ kind: 'installing' });
        await update.downloadAndInstall((e) => {
          if (e.event === 'Started') total = e.data.contentLength ?? 0;
          else if (e.event === 'Progress') {
            done += e.data.chunkLength;
            if (total) setState({ kind: 'installing', progress: done / total });
          }
        });
        const { relaunch } = await import('@tauri-apps/plugin-process');
        await relaunch();
      },
    });
  } catch (e) {
    // the release has no Mac build in its latest.json
    if (isNativeMac && /`platforms` object/.test(String(e))) return setState({ kind: quiet ? 'idle' : 'manual' });
    setState(quiet ? { kind: 'idle' } : { kind: 'error', message: String(e) });
  }
}

/** Windows: one quiet update check per start; a toast points to Settings when there is one. */
export function checkForUpdateOnStart() {
  if (!isNativeDesktop) return;
  void checkForUpdate((s) => {
    if (s.kind === 'available') useUI.getState().toast(`Alembic Studio Local ${s.version} is available. Install it in Settings → App updates.`, 'info');
  }, true);
}

export function AppUpdatesSection() {
  const [version, setVersion] = useState<string>();
  const [state, setState] = useState<UpdateState>({ kind: 'idle' });
  useEffect(() => {
    void getVersion().then(setVersion);
    if (isNativeDesktop) void checkForUpdate(setState);
  }, []);

  return (
    <div className="text-sm">
      <p className="mb-3 flex items-center gap-2 text-xs text-muted">
        <Download size={15} className="shrink-0 text-accent" /> Alembic Studio Local {version ?? ''} · alpha builds
      </p>
      {isNativeDesktop ? (
        <div className="mt-3 space-y-2">
          {state.kind === 'checking' && (
            <p className="flex items-center gap-2 text-xs text-muted">
              <Spinner size={12} /> Checking for updates…
            </p>
          )}
          {state.kind === 'none' && <p className="text-xs text-emerald-300">You have the latest version.</p>}
          {state.kind === 'manual' && <p className="text-xs text-muted">The latest release has no automatic update for Mac. New versions are on the releases page.</p>}
          {state.kind === 'error' && <p className="text-xs text-red-400">Could not check for updates: {state.message}</p>}
          {state.kind === 'available' && (
            <div className="rounded border border-amber-900/60 bg-amber-950/30 p-2 text-xs text-amber-200">
              <div className="font-medium">Version {state.version} is available.</div>
              {state.notes && <div className="mt-1 max-h-32 overflow-y-auto whitespace-pre-line text-muted">{state.notes}</div>}
              <button className="btn btn-primary mt-2" onClick={() => void state.install().catch((e) => setState({ kind: 'error', message: String(e) }))}>
                <Download size={14} /> Install and restart
              </button>
            </div>
          )}
          {state.kind === 'installing' && (
            <p className="flex items-center gap-2 text-xs text-muted">
              <Spinner size={12} /> Installing{state.progress != null ? ` · ${Math.round(state.progress * 100)}%` : ''}… the app restarts when done.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn" disabled={state.kind === 'checking' || state.kind === 'installing'} onClick={() => void checkForUpdate(setState)}>
              <RefreshCw size={14} /> Check for updates
            </button>
            <button className="btn" onClick={() => void openExternal(RELEASES_URL)}>
              <ExternalLink size={14} /> Releases
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-muted">
            Get updates with Obtainium: it watches the GitHub releases and installs new versions. Add Alembic once, then Obtainium tells you about every new build.
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={() => void openExternal(OBTAINIUM_URL)}>
              <Download size={14} /> Add to Obtainium
            </button>
            <button className="btn" onClick={() => void openExternal(RELEASES_URL)}>
              <ExternalLink size={14} /> Releases
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
