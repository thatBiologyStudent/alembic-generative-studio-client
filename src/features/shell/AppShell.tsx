import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { safeGet, safeSet } from '../../lib/storage';
import { Sidebar } from './Sidebar';

const INSPECTOR_MIN = 320;
const INSPECTOR_MAX = 560;
const INSPECTOR_DEFAULT = 380;

/**
 * Desktop app shell: projects sidebar | centre | optional inspector (added in phase 3c).
 * Full height, no page scroll. Phones don't use this shell (see main.tsx).
 */
export function AppShell({ centre, inspector }: { centre: ReactNode; inspector?: ReactNode }) {
  const [inspW, setInspW] = useState(() => {
    const stored = Number(safeGet('inspectorWidth'));
    return Math.max(INSPECTOR_MIN, Math.min(INSPECTOR_MAX, stored || INSPECTOR_DEFAULT));
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => safeGet('sidebarCollapsed') === '1');
  const dragging = useRef(false);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((c) => {
      safeSet('sidebarCollapsed', c ? '0' : '1');
      return !c;
    });
  }, []);

  // Ctrl+B / Cmd+B toggles the sidebar (ignored while typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'b') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      toggleSidebar();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSidebar]);

  // same pointer logic as the chat column in Workspace: drag the edge, save on release.
  // The inspector is flush with the window's right edge, so its width is the distance
  // from the pointer to that edge.
  const onMove = useCallback((e: PointerEvent) => {
    if (!dragging.current) return;
    setInspW(Math.max(INSPECTOR_MIN, Math.min(INSPECTOR_MAX, window.innerWidth - e.clientX)));
  }, []);
  useEffect(() => {
    const up = () => {
      if (dragging.current) {
        dragging.current = false;
        document.body.style.userSelect = '';
        safeSet('inspectorWidth', String(inspW));
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', up);
    };
  }, [onMove, inspW]);

  return (
    <div className="flex h-full overflow-hidden">
      <Sidebar collapsed={sidebarCollapsed} onToggle={toggleSidebar} />
      <div className="flex min-w-0 flex-1 flex-col">{centre}</div>
      {inspector !== undefined && (
        <>
          <div
            className="w-1 shrink-0 cursor-col-resize bg-transparent transition hover:bg-accent/50"
            onPointerDown={() => {
              dragging.current = true;
              document.body.style.userSelect = 'none';
            }}
          />
          <div style={{ width: inspW }} className="shrink-0 border-l border-line bg-[#101014]">
            {inspector}
          </div>
        </>
      )}
    </div>
  );
}
