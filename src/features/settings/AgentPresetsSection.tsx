import { useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { askConfirm } from '../../components/ConfirmDialog';
import { deleteAgentPreset, saveAgentPreset, updateAgentPreset, useAgentPresets, type AgentPreset } from '../../lib/agentPresets';

/** Saved assistant personas: replace the built-in behaviour lines of the chat system prompt. Activated per project in the generation settings. */
export function AgentPresetsSection() {
  const presets = useAgentPresets();
  const [editing, setEditing] = useState<AgentPreset | 'new' | null>(null);

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <button className="btn-primary" onClick={() => setEditing('new')}>
          <Plus size={15} /> New preset
        </button>
      </div>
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
    </div>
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
