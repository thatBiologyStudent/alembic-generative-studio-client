import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './cx';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children?: ReactNode;
  /** Appended to the panel's classes. */
  className?: string;
}

const TRANSITION_MS = 200;

/** Phone bottom sheet: slides up from the bottom, rounded top, grab handle, scrolling content.
 *  Closes on Escape and backdrop click. CSS transition only. */
export function Sheet({ open, onClose, title, children, className }: SheetProps) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      // two frames so the initial (off-screen) style is applied before transitioning in
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), TRANSITION_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  return createPortal(
    <div
      className={cx(
        'fixed inset-0 z-50 flex items-end justify-center bg-[rgba(5,5,6,0.7)] transition-opacity duration-200',
        shown ? 'opacity-100 backdrop-blur-sm' : 'opacity-0',
      )}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={cx(
          'relative flex max-h-[80vh] w-full max-w-lg flex-col rounded-t-2xl border border-b-0 border-[#2A2A34] bg-panel shadow-2xl',
          'transition-transform duration-200 ease-out',
          shown ? 'translate-y-0' : 'translate-y-full',
          className,
        )}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[#363642]" />
        {title !== undefined && (
          <div className="px-4 pt-3 pb-1">
            <h2 className="font-display text-lg text-[#ECEAE4]">{title}</h2>
          </div>
        )}
        <div className="overflow-y-auto px-4 py-3">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
