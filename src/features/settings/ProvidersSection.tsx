import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Image as ImageIcon, MessageSquare, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { db, type Connection } from '../../db/schema';
import { deleteConnection } from '../../db/repo';
import { presetById } from '../../providers/presets';
import { forgetModelLists } from '../../providers/models';
import { askConfirm } from '../../components/ConfirmDialog';
import { isNative } from '../../lib/native';
import { Badge, Button } from '../../ui';
import { ConnectionDialog } from './ConnectionDialog';

/** Providers list: connection row cards with Edit/Delete, Add provider, and the connection editor dialog. */
export function ProvidersSection() {
  const conns = useLiveQuery(() => db.connections.toCollection().sortBy('createdAt'), []);
  const [editing, setEditing] = useState<{ conn?: Connection } | null>(null);

  return (
    <div>
      {conns?.length === 0 && <p className="mb-3 text-sm text-muted">No providers yet.</p>}
      <div className="space-y-2">
        {conns?.map((c) => {
          const Icon = c.chatApi && c.imageApi ? Sparkles : c.imageApi ? ImageIcon : MessageSquare;
          return (
            <div key={c.id} className="flex items-center gap-3 rounded-xl border border-line bg-panel2 p-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1C1C22] text-accent">
                <Icon size={16} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[13.5px] font-medium text-[#ECEAE4]">
                  {c.name}
                  {c.chatApi && <Badge tone="blue">chat</Badge>}
                  {c.imageApi && <Badge tone="amber">images</Badge>}
                  {!isNative && c.useProxy && <Badge tone="neutral">proxy</Badge>}
                </div>
                <div className="truncate font-mono text-[11px] text-[#706D64]">
                  {presetById(c.preset).name}
                  {c.baseUrl && ` · ${c.baseUrl}`}
                </div>
              </div>
              <Button variant="secondary" size="sm" icon={<Pencil size={13} />} onClick={() => setEditing({ conn: c })}>
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                muteIcon
                icon={<Trash2 size={14} />}
                title="Delete"
                aria-label={`Delete provider ${c.name}`}
                // ! beats the ghost variant's hover:text-[#ECEAE4] regardless of CSS order
                className="hover:text-crimson!"
                onClick={async () => {
                  if (!(await askConfirm(`Delete provider "${c.name}"?`))) return;
                  forgetModelLists(c.id);
                  await deleteConnection(c.id);
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-3">
        <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={() => setEditing({})}>
          Add provider
        </Button>
      </div>
      {editing && <ConnectionDialog conn={editing.conn} onClose={() => setEditing(null)} />}
    </div>
  );
}
