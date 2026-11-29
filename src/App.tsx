import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { handleGlobalKey } from './app/shortcutActions';
import { useFileWatch } from './app/useFileWatch';
import DropOverlay from './components/DropOverlay';
import EmptyState from './components/EmptyState';
import PaneGrid from './components/PaneGrid';
import TitleBar from './components/TitleBar';
import Toasts from './components/Toasts';
import UnsavedChangesDialog from './components/UnsavedChangesDialog';
import * as platform from './lib/platform';
import { applyThemeVars } from './lib/themes';
import { openTargetFor } from './lib/windows';
import { selectActivePane, selectShellTheme, useAppStore } from './store/appStore';

const PreferencesDialog = lazy(() => import('./components/PreferencesDialog'));
const AboutDialog = lazy(() => import('./components/AboutDialog'));
const ShortcutsDialog = lazy(() => import('./components/ShortcutsDialog'));
const LicensesDialog = lazy(() => import('./components/LicensesDialog'));

export default function App() {
  const appRef = useRef<HTMLDivElement>(null);
  const startupOpened = useRef(false);
  const [dragActive, setDragActive] = useState(false);

  const ready = useAppStore((state) => state.ready);
  const initError = useAppStore((state) => state.initError);
  const hasPanes = useAppStore((state) => state.panes.length > 0);
  const dialog = useAppStore((state) => state.dialog);
  const density = useAppStore((state) => state.settings.uiDensity);
  const animations = useAppStore((state) => state.settings.animations);
  const activeName = useAppStore((state) => selectActivePane(state)?.file.name ?? null);
  const shellTheme = useAppStore(selectShellTheme);
  const loading = useAppStore((state) => state.panes.some((pane) => pane.loading));

  useEffect(() => {
    void useAppStore.getState().init();
    // Cold-start measurement, visible in the WebView2 performance panel (P9).
    requestAnimationFrame(() => {
      try {
        performance.measure('dv:first-paint', 'dv:boot');
      } catch {
        // The boot mark is missing in tests.
      }
    });
  }, []);

  useLayoutEffect(() => {
    const element = appRef.current;
    if (!element) return;
    applyThemeVars(element, shellTheme.vars);
    document.documentElement.style.colorScheme = shellTheme.meta.appearance;
    document.body.style.background = shellTheme.vars['--dv-bg'] ?? '';
    void platform.setNativeTheme(shellTheme.meta.appearance);
  }, [shellTheme]);

  // Follow Windows light/dark for the default theme when asked to (O7).
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => useAppStore.getState().setSystemDark(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    void platform.setWindowTitle(activeName ? `${activeName} - Doc Viewer` : 'Doc Viewer');
  }, [activeName]);

  useEffect(() => {
    void platform.setTaskbarProgress(loading);
  }, [loading]);

  useEffect(() => {
    if (!ready || startupOpened.current) return;
    startupOpened.current = true;
    void platform.initialFiles().then((paths) => {
      if (paths.length > 0) void useAppStore.getState().openPaths(paths);
    });
  }, [ready]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void platform
      .listenForSecondInstance((paths) => {
        const state = useAppStore.getState();
        if (openTargetFor(state.panes.length) === 'current-window') {
          void state.openPaths(paths);
          return;
        }
        void platform.openInNewWindow(paths).catch((error: unknown) => {
          state.toast((error as Error)?.message ?? String(error), 'error');
        });
      })
      .then((cleanup) => {
        unlisten = cleanup;
      });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void platform
      .listenForFileDrop((result) => void useAppStore.getState().openPicked(result), setDragActive)
      .then((cleanup) => {
        unlisten = cleanup;
      });
    return () => unlisten?.();
  }, []);

  // Closing the window with unsaved edits asks Save / Discard / Cancel.
  // Without unsaved edits the wrapper completes the close itself.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void platform
      .onCloseRequested((event) => {
        const state = useAppStore.getState();
        if (!state.hasUnsavedChanges()) return;
        event.preventDefault();
        state.requestCloseApp();
      })
      .then((cleanup) => {
        unlisten = cleanup;
      });
    return () => unlisten?.();
  }, []);

  // The browser preview gets the same warning through the browser's own prompt.
  useEffect(() => {
    if (platform.IS_TAURI) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!useAppStore.getState().hasUnsavedChanges()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  useEffect(() => {
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  useFileWatch();

  return (
    <div
      className="app"
      ref={appRef}
      data-appearance={shellTheme.meta.appearance}
      data-density={density}
      data-animations={animations ? 'on' : 'off'}
    >
      <TitleBar />
      <main className="workspace">
        {initError ? (
          <div className="init-error">
            <div className="init-error-kicker">Startup issue</div>
            <h1>Doc Viewer could not load its library.</h1>
            <p>{initError}</p>
            <div className="init-error-actions">
              <button type="button" className="button button-primary" onClick={() => window.location.reload()}>
                Try again
              </button>
              {platform.IS_TAURI && (
                <button type="button" className="button" onClick={() => void platform.openDataFolder()}>
                  Open data folder
                </button>
              )}
            </div>
          </div>
        ) : !ready ? (
          <div className="boot">
            <div className="boot-mark" />
            <span>Opening Doc Viewer</span>
          </div>
        ) : hasPanes ? (
          <PaneGrid />
        ) : (
          <EmptyState />
        )}
      </main>

      {dragActive && <DropOverlay />}
      <Toasts />
      <Suspense fallback={null}>
        {dialog === 'preferences' && <PreferencesDialog />}
        {dialog === 'about' && <AboutDialog />}
        {dialog === 'shortcuts' && <ShortcutsDialog />}
        {dialog === 'licenses' && <LicensesDialog />}
      </Suspense>
      <UnsavedChangesDialog />
    </div>
  );
}
