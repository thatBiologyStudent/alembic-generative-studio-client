import { Link, useLocation } from 'react-router-dom';
import { Settings } from 'lucide-react';

/** Mezzanine centre-header button style (Export, Settings, gallery toolbar). */
export const headerBtn =
  'inline-flex items-center gap-1.5 rounded-lg border border-[#272731] bg-[#16161C] px-2.5 py-1.5 text-xs font-medium text-[#ECEAE4] transition-colors hover:bg-[#21212B]';

/** Settings button for the desktop centre headers (ProjectBar + Welcome): opens the settings dialog over the current view. */
export function HeaderSettingsButton() {
  const location = useLocation();
  return (
    <Link to="/settings" state={{ background: location }} className={headerBtn} title="Settings">
      <Settings className="h-3.5 w-3.5 text-[#D99B3E]" /> Settings
    </Link>
  );
}
