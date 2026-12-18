/**
 * Auto-grow a textarea to its content, capped at maxPx.
 *
 * Guards against measuring while the element is not rendered: the phone panes
 * stay mounted but display:none (Workspace), where scrollHeight reads 0 — the
 * old inline effects pinned height:0px there and nothing re-measured until the
 * user typed. Measuring is skipped while hidden, and a ResizeObserver
 * re-measures when the element becomes visible or changes width.
 */
import { useEffect } from 'react';

export function useAutoGrow(ref: { current: HTMLTextAreaElement | null }, value: string, maxPx: number): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      // not rendered (display:none or detached): scrollHeight would read 0 and pin the height
      if (el.scrollHeight === 0 || el.getClientRects().length === 0) return;
      el.style.height = 'auto';
      el.style.height = Math.min(maxPx, el.scrollHeight) + 'px';
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, value, maxPx]);
}
