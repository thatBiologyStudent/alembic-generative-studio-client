import { create } from 'zustand';
import { useEffect, useRef } from 'react';

/**
 * In-app replacement for window.confirm(). Android's WebView shows no browser dialogs (confirm() returns false
 * at once), so deletes etc. silently did nothing in the Android app.
 */
interface Pending {
  message: string;
  okLabel: string;
  resolve: (ok: boolean) => void;
}

const useConfirm = create<{ pending?: Pending }>(() => ({}));

export function askConfirm(message: string, okLabel = 'Delete'): Promise<boolean> {
  return new Promise((resolve) => {
    useConfirm.getState().pending?.resolve(false);
    useConfirm.setState({ pending: { message, okLabel, resolve } });
  });
}

export function ConfirmHost() {
  const pending = useConfirm((s) => s.pending);
  const ok = useRef<HTMLButtonElement>(null);
  const done = (v: boolean) => {
    pending?.resolve(v);
    useConfirm.setState({ pending: undefined });
  };
  useEffect(() => {
    if (!pending) return;
    ok.current?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && done(false);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);
  if (!pending) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4" onMouseDown={() => done(false)}>
      <div className="card w-full max-w-sm p-5 shadow-2xl" role="alertdialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
        <p className="text-sm leading-relaxed whitespace-pre-line">{pending.message}</p>
        <div className="mt-5 flex justify-end gap-2">
          {pending.okLabel !== 'OK' && (
            <button className="btn" onClick={() => done(false)}>
              Cancel
            </button>
          )}
          <button ref={ok} className="btn btn-primary" onClick={() => done(true)}>
            {pending.okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
