import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cx } from './cx';
import { Button } from './Button';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** Max panel width in px. */
  width?: number;
  children?: ReactNode;
  footer?: ReactNode;
  /** Appended to the panel's classes. */
  className?: string;
  /** Custom layout: skips the title/close header row and the content padding — children render directly in the panel. */
  flush?: boolean;
  /** Fill the whole screen (phones): no backdrop padding, no rounding, no max width. */
  fullscreen?: boolean;
}

/** Modal dialog rendered in a portal. Closes on Escape and backdrop click; focuses the panel on open. */
export function Dialog({ open, onClose, title, width = 560, children, footer, className, flush = false, fullscreen = false }: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className={cx(
        'fixed inset-0 z-50 flex bg-[rgba(5,5,6,0.7)] backdrop-blur-sm',
        fullscreen ? 'flex-col' : 'items-center justify-center p-4',
      )}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={cx(
          fullscreen
            ? 'flex h-full w-full flex-col overflow-hidden bg-panel outline-none'
            : 'w-full rounded-[14px] border border-[#2A2A34] bg-panel shadow-2xl outline-none',
          className,
        )}
        style={fullscreen ? undefined : { maxWidth: width }}
      >
        {!flush && (
          <div className="flex items-start justify-between gap-3 px-5 pt-4">
            {title !== undefined ? (
              <h2 className="font-display text-xl text-[#ECEAE4]">{title}</h2>
            ) : (
              <span />
            )}
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              muteIcon
              icon={<X size={15} />}
              onClick={onClose}
              aria-label="Close"
              className="-mt-0.5 -mr-1.5 shrink-0"
            />
          </div>
        )}
        {flush ? children : <div className="px-5 py-4">{children}</div>}
        {footer !== undefined && !flush && (
          <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
