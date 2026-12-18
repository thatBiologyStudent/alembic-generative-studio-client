import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, HashRouter, Route, Routes, useLocation, useParams } from 'react-router-dom';
import './index.css';
import { ProjectList } from './features/projects/ProjectList';
import { Workspace } from './features/workspace/Workspace';
import { SettingsDialog } from './features/settings/SettingsDialog';
import { OAuthCallback } from './features/settings/OAuthCallback';
import { Toasts } from './components/Toasts';
import { OutputFolderBanner } from './components/OutputFolderBanner';
import { PwaUpdatePrompt } from './components/Pwa';
import { SiteAnalytics } from './components/SiteAnalytics';
import { ensureDemoConnections } from './features/settings/bootstrap';
import { BASE } from './lib/base';
import { cleanupPendingSignIns } from './lib/oauth';
import { DramatisBridge } from './components/DramatisBridge';
import { initDramatisBridge } from './lib/dramatis';
import { ErrorBoundary } from './components/CrashScreen';
import { ConfirmHost } from './components/ConfirmDialog';
import { AppShell } from './features/shell/AppShell';
import { Welcome } from './features/shell/Welcome';
import { Inspector } from './features/shell/Inspector';
import { ToolsProvider } from './features/viewer/ToolsContext';
import { SyncDialogHost } from './features/sync/SyncDialog';
import { useUI } from './store/ui';
import { useIsMobile } from './lib/useMobile';
import { isNative } from './lib/native';
import { registerNativeAcp } from './lib/acpNative';
import { checkForUpdateOnStart } from './features/settings/AppUpdates';
import { flushNativeOutput } from './lib/nativeOutput';

// dev-only UI kit preview at /ui; in production this is null and the route (and its chunk) do not exist
const UiPreview = import.meta.env.DEV ? lazy(() => import('./ui/UiPreview')) : null;

/** `/`: phones keep the classic project list; desktop gets the shell with the welcome centre. */
function Home() {
  const mobile = useIsMobile();
  return mobile ? <ProjectList /> : <AppShell centre={<Welcome />} />;
}

/** `/p/:id`: phones keep today's workspace; desktop wraps its centre content (header + gallery/viewer)
 *  in the shell with the inspector. Both paths share the tool-state provider so the centre
 *  viewer's overlays and the tool panels (phone docked panel / desktop inspector) stay in sync. */
function ProjectPage() {
  const mobile = useIsMobile();
  const { id = '' } = useParams();
  const viewing = useUI((s) => s.viewing[id]);
  return (
    <ToolsProvider imageId={viewing}>
      {mobile ? <Workspace /> : <AppShell centre={<Workspace />} inspector={<Inspector projectId={id} />} />}
    </ToolsProvider>
  );
}

// the app started: the startup watchdog in index.html can stand down
(window as any).__alembicBooted = true;
void ensureDemoConnections();
cleanupPendingSignIns();
if (isNative) {
  // installed app: flush pending media saves, check for updates, register the ACP agent bridge
  void flushNativeOutput();
  checkForUpdateOnStart();
  registerNativeAcp();
  window.addEventListener('focus', () => void flushNativeOutput());
} else {
  initDramatisBridge();
}

// the installed app runs from a file/asset URL, so it needs hash routing
const Router = isNative ? HashRouter : BrowserRouter;

/**
 * Routes. The first <Routes> renders the app at the background location when a settings
 * dialog was opened over the current view (links pass state={{ background: location }});
 * a direct visit to /settings has no background, so the catch-all renders Home underneath.
 * The second <Routes> matches the real location and puts the settings dialog on top.
 */
function AppRoutes() {
  const location = useLocation();
  const background = (location.state as { background?: typeof location } | null)?.background;
  const settingsOpen = location.pathname === '/settings' || location.pathname.startsWith('/settings/');
  return (
    <>
      <Routes location={background ?? location}>
        <Route path="/" element={<Home />} />
        <Route path="/p/:id" element={<ProjectPage />} />
        <Route path="/oauth/callback" element={<OAuthCallback />} />
        {UiPreview && (
          <Route
            path="/ui"
            element={
              <Suspense fallback={null}>
                <UiPreview />
              </Suspense>
            }
          />
        )}
        <Route path="*" element={<Home />} />
      </Routes>
      {settingsOpen && (
        <Routes>
          <Route path="/settings/:section?" element={<SettingsDialog />} />
        </Routes>
      )}
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <Router basename={isNative ? undefined : BASE.replace(/\/+$/, '') || undefined}>
        <AppRoutes />
        <Toasts />
        <ConfirmHost />
        <SyncDialogHost />
        {!isNative && (
          <>
            <OutputFolderBanner />
            <PwaUpdatePrompt />
            <SiteAnalytics />
            <DramatisBridge />
          </>
        )}
      </Router>
    </ErrorBoundary>
  </React.StrictMode>,
);
