import { useState } from 'react';
import { Check, Image as ImageIcon, Plus, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Chip, Dialog, Field, Input, Section, Segmented, Select, Sheet, Tabs, Textarea } from './index';

/** Dev-only preview of the src/ui kit, mounted at /ui when import.meta.env.DEV. */
export default function UiPreview() {
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [provider, setProvider] = useState('openrouter');
  const [seg, setSeg] = useState<'all' | 'images' | 'chat'>('all');
  const [segSm, setSegSm] = useState<'day' | 'week'>('day');
  const [tab, setTab] = useState<'general' | 'providers' | 'keys'>('general');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [chipActive, setChipActive] = useState(true);
  const [loading, setLoading] = useState(false);

  return (
    <div className="min-h-full bg-bg px-6 py-8 text-[#ECEAE4]">
      <div className="mx-auto max-w-3xl space-y-8">
        <header>
          <h1 className="font-display text-2xl">UI kit preview</h1>
          <p className="mt-1 text-sm text-muted">Dev-only page at /ui — this route does not exist in production builds.</p>
        </header>

        <Section title="Buttons" icon={<SlidersHorizontal size={12} />}>
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" icon={<Plus size={13} />}>Primary sm</Button>
              <Button variant="primary" size="md" icon={<Plus size={14} />}>Primary md</Button>
              <Button variant="secondary" size="sm">Secondary sm</Button>
              <Button variant="secondary" size="md">Secondary md</Button>
              <Button variant="ghost" size="sm">Ghost sm</Button>
              <Button variant="ghost" size="md">Ghost md</Button>
              <Button variant="danger" size="sm" icon={<Trash2 size={13} />}>Danger sm</Button>
              <Button variant="danger" size="md" icon={<Trash2 size={14} />}>Danger md</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" iconOnly icon={<Search size={13} />} aria-label="Search sm" />
              <Button variant="secondary" size="md" iconOnly icon={<Search size={14} />} aria-label="Search md" />
              <Button variant="ghost" size="md" iconOnly icon={<SlidersHorizontal size={14} />} aria-label="Settings" />
              <Button variant="primary" size="sm" loading>Loading sm</Button>
              <Button variant="primary" size="md" loading icon={<Plus size={14} />}>Loading md</Button>
              <Button
                variant="secondary"
                size="sm"
                loading={loading}
                icon={<Check size={13} />}
                onClick={() => {
                  setLoading(true);
                  window.setTimeout(() => setLoading(false), 1500);
                }}
              >
                Click to load
              </Button>
              <Button variant="secondary" size="md" disabled>Disabled</Button>
            </div>
          </Card>
        </Section>

        <Section title="Fields">
          <Card className="space-y-4">
            <Field label="Name" hint="Shown in the project header.">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Type a name" />
            </Field>
            <Field label="Description">
              <Textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="A few words…" />
            </Field>
            <Field label="Provider" hint="Native select with a chevron.">
              <Select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                options={[
                  { value: 'openrouter', label: 'OpenRouter' },
                  { value: 'replicate', label: 'Replicate' },
                  { value: 'fal', label: 'fal.ai' },
                ]}
              />
            </Field>
            <Field label="With children instead of options">
              <Select value={provider} onChange={(e) => setProvider(e.target.value)}>
                <option value="openrouter">OpenRouter</option>
                <option value="replicate">Replicate</option>
              </Select>
            </Field>
          </Card>
        </Section>

        <Section title="Segmented">
          <Card className="flex flex-wrap items-center gap-4">
            <Segmented
              value={seg}
              onChange={setSeg}
              options={[
                { value: 'all', label: 'All', count: 24 },
                { value: 'images', label: 'Images', count: 18, icon: <ImageIcon size={13} /> },
                { value: 'chat', label: 'Chat', count: 6 },
              ]}
            />
            <Segmented
              size="sm"
              value={segSm}
              onChange={setSegSm}
              options={[
                { value: 'day', label: 'Day' },
                { value: 'week', label: 'Week' },
              ]}
            />
          </Card>
        </Section>

        <Section title="Tabs">
          <Card>
            <Tabs
              value={tab}
              onChange={setTab}
              options={[
                { value: 'general', label: 'General' },
                { value: 'providers', label: 'Providers', count: 3 },
                { value: 'keys', label: 'Keys' },
              ]}
              trailing={<Badge tone="amber">beta</Badge>}
            />
            <p className="pt-3 text-sm text-muted">Active tab: {tab}</p>
          </Card>
        </Section>

        <Section title="Chips & badges" action={<Badge tone="neutral">action slot</Badge>}>
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Chip>Plain chip</Chip>
              <Chip icon={<ImageIcon size={12} />}>With icon</Chip>
              <Chip active={chipActive} onClick={() => setChipActive((v) => !v)} icon={<Check size={12} />}>
                Clickable {chipActive ? 'active' : 'inactive'}
              </Chip>
              <Chip active>Active</Chip>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">Neutral</Badge>
              <Badge tone="amber">Amber</Badge>
              <Badge tone="green">Green</Badge>
              <Badge tone="red">Red</Badge>
              <Badge tone="blue">Blue</Badge>
            </div>
          </Card>
        </Section>

        <Section title="Overlays">
          <Card className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={() => setDialogOpen(true)}>Open dialog</Button>
            <Button variant="secondary" onClick={() => setSheetOpen(true)}>Open sheet</Button>
          </Card>
        </Section>
      </div>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Dialog title"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => setDialogOpen(false)}>Save</Button>
          </>
        }
      >
        <p className="text-sm text-[#CFCBC0]">
          Closes on Escape, backdrop click or the X. Focus moves to the panel on open.
        </p>
        <Field label="Name" className="mt-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Type a name" />
        </Field>
      </Dialog>

      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Bottom sheet">
        <div className="space-y-2">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="rounded-lg border border-line bg-panel2 px-3 py-2 text-sm text-[#CFCBC0]">
              Row {i + 1} — content scrolls inside the 80vh sheet.
            </div>
          ))}
        </div>
        <div className="pt-3">
          <Button variant="primary" className="w-full" onClick={() => setSheetOpen(false)}>Done</Button>
        </div>
      </Sheet>
    </div>
  );
}
