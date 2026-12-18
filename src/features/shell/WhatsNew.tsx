import { CHANGELOG } from '../../changelog';
import { Badge, Dialog } from '../../ui';

/** "What's new" dialog: the changelog, newest first. Opening it marks the version as seen
 *  (localStorage 'whatsNewSeen') so the footer dot disappears. */
export function WhatsNewDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="What's new" width={520}>
      <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
        {CHANGELOG.map((entry) => (
          <div key={entry.version}>
            <div className="flex items-center gap-2">
              <Badge tone="amber">{entry.version}</Badge>
              <span className="font-display text-[17px] text-[#ECEAE4]">{entry.title}</span>
              <span className="ml-auto shrink-0 font-mono text-[10px] text-[#706D64]">{entry.date}</span>
            </div>
            <ul className="mt-2 space-y-1.5">
              {entry.items.map((item, i) => (
                <li key={i} className="flex gap-2 text-[13px] leading-snug text-[#CFCBC0]">
                  <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-accent" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
