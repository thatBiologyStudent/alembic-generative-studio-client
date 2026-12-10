import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Check, Pencil, Plus, Shuffle, Trash2, X } from 'lucide-react';
import { db, type Connection } from '../../db/schema';
import { deleteConnection } from '../../db/repo';
import { presetById } from '../../providers/presets';
import { forgetModelLists } from '../../providers/models';
import { checkProxy } from '../../lib/http';
import { isNative } from '../../lib/native';
import { ConnectionDialog } from './ConnectionDialog';
import { BackupSection, NativeOutputSection, OutputSection } from './OutputAndBackup';
import { BASE } from '../../lib/base';
import { BackLink } from '../../components/BackLink';
import { askConfirm } from '../../components/ConfirmDialog';
import { AppUpdatesSection } from './AppUpdates';
import { deleteAgentPreset, saveAgentPreset, updateAgentPreset, useAgentPresets, type AgentPreset } from '../../lib/agentPresets';

export function SettingsPage() {
  const conns = useLiveQuery(() => db.connections.toCollection().sortBy('createdAt'), []);
  const [editing, setEditing] = useState<{ conn?: Connection } | null>(null);
  const [usage, setUsage] = useState<string>();
  const [proxyOk, setProxyOk] = useState<boolean>();

  useEffect(() => {
    checkProxy().then(setProxyOk);
    navigator.storage?.estimate?.().then((e) => {
      if (e.usage !== undefined) setUsage(`${(e.usage / 1024 / 1024).toFixed(1)} MB used${e.quota ? ` of ~${(e.quota / 1024 / 1024 / 1024).toFixed(0)} GB ${isNative ? 'the app’s WebView allows (it grows with free disk space)' : 'the browser allows this site'}` : ''}`);
    });
  }, []);

  return (
    <div className="min-h-full">
      <header className="flex items-center gap-3 border-b border-line px-6 py-4">
        <Link to="/" className="btn-ghost">
          <ArrowLeft size={16} />
        </Link>
        <h1 className="font-semibold">Providers & settings</h1>
        <div className="flex-1" />
        <BackLink compact />
      </header>
      <main className="mx-auto max-w-3xl space-y-5 p-6">
        <div className="rounded-xl border border-violet-900/60 bg-violet-950/30 p-4 text-sm text-violet-100">
          <div className="mb-1 flex items-center gap-1.5 font-medium">
            <Check size={15} /> {isNative ? 'Keys are stored on this device' : 'Keys never leave your browser'}
          </div>
          {isNative ? 'Alembic sends provider requests directly from this device.' : (
            <>API keys and projects are stored in this browser’s IndexedDB. Requests go directly to each provider or through the app server when
              “Route through proxy” is enabled{proxyOk === false ? ' (unavailable on this host)' : ''}.</>
          )}
        </div>

        <section className="card p-5">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="font-semibold">Providers</h2>
            <button className="btn-primary" onClick={() => setEditing({})}>
              <Plus size={15} /> Add provider
            </button>
          </div>
          <p className="mb-4 text-xs text-muted">Add as many as you like. Pick the chat model and image model per project with the pickers under the chat box; star favourites there.</p>
          {conns?.length === 0 && <p className="text-sm text-muted">No providers yet.</p>}
          <div className="space-y-2">
            {conns?.map((c) => (
              <div key={c.id} className="flex items-center gap-3 rounded-lg border border-line bg-panel2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {c.name}
                    {c.chatApi && <span className="rounded bg-sky-900/50 px-1.5 text-[10px] text-sky-300">chat</span>}
                    {c.imageApi && <span className="rounded bg-violet-900/50 px-1.5 text-[10px] text-violet-300">images</span>}
                    {!isNative && c.useProxy && (
                      <span className="flex items-center gap-0.5 rounded bg-zinc-800 px-1.5 text-[10px] text-zinc-400">
                        <Shuffle size={9} /> proxy
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-muted">
                    {presetById(c.preset).name}
                    {c.baseUrl && ` · ${c.baseUrl}`}
                  </div>
                </div>
                <button className="btn-ghost" title="Edit" onClick={() => setEditing({ conn: c })}>
                  <Pencil size={15} />
                </button>
                <button
                  className="btn-ghost text-red-400"
                  title="Delete"
                  onClick={async () => {
                    if (!(await askConfirm(`Delete provider "${c.name}"?`))) return;
                    forgetModelLists(c.id);
                    await deleteConnection(c.id);
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </section>

        {isNative && <AppUpdatesSection />}
        <AgentPresetsSection />

        {isNative ? <NativeOutputSection /> : <OutputSection />}
        <BackupSection />

        <section className="card p-5 text-sm">
          <h2 className="mb-2 font-semibold">Local data</h2>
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
        </section>
      </main>
      {editing && <ConnectionDialog conn={editing.conn} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Saved assistant personas: replace the built-in behaviour lines of the chat system prompt. Activated per project in the generation settings. */
function AgentPresetsSection() {
  const presets = useAgentPresets();
  const [editing, setEditing] = useState<AgentPreset | 'new' | null>(null);

  return (
    <section className="card p-5">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="font-semibold">Assistant presets</h2>
        <button className="btn-primary" onClick={() => setEditing('new')}>
          <Plus size={15} /> New preset
        </button>
      </div>
      <p className="mb-4 text-xs text-muted">
        Each preset replaces the assistant's persona: who it is and how it behaves. The functional instructions (image tools, sizes, model rules) are always
        kept on top. Choose the active preset per project in the generation settings.
      </p>
      {presets.length === 0 && <p className="text-sm text-muted">No presets yet.</p>}
      <div className="space-y-2">
        {presets.map((p) =>
          editing !== 'new' && editing?.id === p.id ? (
            <AgentPresetEditor key={p.id} preset={p} onDone={() => setEditing(null)} />
          ) : (
            <div key={p.id} className="flex items-start gap-3 rounded-lg border border-line bg-panel2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium">{p.name}</div>
                <div className="line-clamp-2 text-xs text-muted" title={p.prompt}>
                  {p.prompt}
                </div>
              </div>
              <button className="btn-ghost" title="Edit" onClick={() => setEditing(p)}>
                <Pencil size={15} />
              </button>
              <button
                className="btn-ghost text-red-400"
                title="Delete preset"
                onClick={async () => {
                  if (!(await askConfirm(`Delete the assistant preset "${p.name}"? Projects using it fall back to the default assistant.`))) return;
                  await deleteAgentPreset(p.id);
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ),
        )}
      </div>
      {editing === 'new' && <AgentPresetEditor onDone={() => setEditing(null)} />}
    </section>
  );
}

function AgentPresetEditor({ preset, onDone }: { preset?: AgentPreset; onDone: () => void }) {
  const [name, setName] = useState(preset?.name ?? '');
  const [prompt, setPrompt] = useState(preset?.prompt ?? '');
  const ok = name.trim() && prompt.trim();
  const save = async () => {
    if (!ok) return;
    if (preset) await updateAgentPreset(preset.id, { name: name.trim(), prompt: prompt.trim() });
    else await saveAgentPreset({ name: name.trim(), prompt: prompt.trim() });
    onDone();
  };
  return (
    <div className="space-y-1.5 rounded-lg border border-line bg-bg p-3">
      <input className="input w-full" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Preset name, e.g. Pixel-art game assistant" />
      <textarea
        className="input h-40 w-full font-mono text-xs"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder={'Who the assistant is and how it behaves, one instruction per line, e.g.:\nYou are a grumpy pixel-art game asset designer.\nAnswer in short sentences.'}
      />
      <div className="flex justify-end gap-1.5">
        <button className="btn" onClick={onDone}>
          <X size={12} /> Cancel
        </button>
        <button className="btn-primary" disabled={!ok} onClick={() => void save()}>
          <Check size={12} /> Save
        </button>
      </div>
    </div>
  );
}
