import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import AboutDialog from './components/AboutDialog';
import DropOverlay from './components/DropOverlay';
import EmptyState from './components/EmptyState';
import LicensesDialog from './components/LicensesDialog';
import PaneGrid from './components/PaneGrid';
import PreferencesDialog from './components/PreferencesDialog';
import ShortcutsDialog from './components/ShortcutsDialog';
import TitleBar from './components/TitleBar';
import Toasts from './components/Toasts';
import { DEFAULT_READING_PREFS } from './lib/defaults';
import { effectivePrefs } from './lib/prefs';
import * as platform from './lib/platform';
import { applyThemeVars, findTheme } from './lib/themes';
import { clamp, isEditableTarget } from './lib/utils';
import {
  selectActivePane,
  selectThemeForPane,
  useAppStore,
} from './store/appStore';

export default function App() {
  const appRef = useRef<HTMLDivElement>(null);
  const startupOpened = useRef(false);
  const [dragActive, setDragActive] = useState(false);

  const ready = useAppStore((state) => state.ready);
  const initError = useAppStore((state) => state.initError);
  const panes = useAppStore((state) => state.panes);
  const activePane = useAppStore(selectActivePane);
  const activeTheme = useAppStore((state) => {
    const pane = selectActivePane(state);
    return pane
      ? selectThemeForPane(state, pane)
      : findTheme(state.themes, state.settings.defaultThemeId);
  });

  useEffect(() => {
    void useAppStore.getState().init();
  }, []);

  useLayoutEffect(() => {
    const element = appRef.current;
    if (!element) return;

    applyThemeVars(element, activeTheme.vars);
    document.documentElement.style.colorScheme = activeTheme.meta.appearance;
    void platform.setNativeTheme(activeTheme.meta.appearance);
  }, [activeTheme]);

  useEffect(() => {
    void platform.setWindowTitle(
      activePane ? `${activePane.file.name} - Doc Viewer` : 'Doc Viewer',
    );
  }, [activePane?.file.name]);

  useEffect(() => {
    if (!ready || startupOpened.current) return;
    startupOpened.current = true;
    void platform.startupFiles().then((paths) => {
      if (paths.length > 0) {
        void useAppStore.getState().openPaths(paths);
      }
    });
  }, [ready]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void platform
      .listenForSecondInstance((paths) => {
        void useAppStore.getState().openPaths(paths);
      })
      .then((cleanup) => {
        unlisten = cleanup;
      });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void platform
      .listenForFileDrop(
        (files) => {
          if (files.length === 0) {
            useAppStore.getState().toast('Those files are not supported by Doc Viewer.', 'error');
            return;
          }
          void useAppStore.getState().openFiles(files);
        },
        setDragActive,
      )
      .then((cleanup) => {
        unlisten = cleanup;
      });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const state = useAppStore.getState();
      const pane = selectActivePane(state);
      const editable = isEditableTarget(event.target);
      const modifier = event.ctrlKey || event.metaKey;

      if (event.key === 'Escape') {
        if (state.dialog) {
          state.closeDialog();
          return;
        }
        if (pane?.findOpen) {
          state.updatePane(pane.id, { findOpen: false });
          return;
        }
        if (pane?.highlightsOpen) {
          state.updatePane(pane.id, { highlightsOpen: false });
        }
        return;
      }

      if (editable) return;

      if (modifier && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        void platform.pickDocuments().then((files) => state.openFiles(files));
        return;
      }

      if (modifier && event.key.toLowerCase() === 'w') {
        event.preventDefault();
        if (pane) void state.closePane(pane.id);
        return;
      }

      if (modifier && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        if (pane) state.updatePane(pane.id, { findOpen: true });
        return;
      }

      if (modifier && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        if (pane) state.updatePane(pane.id, { outlineOpen: !pane.outlineOpen });
        return;
      }

      if (modifier && event.key.toLowerCase() === 'h') {
        event.preventDefault();
        if (pane) state.updatePane(pane.id, { highlightsOpen: !pane.highlightsOpen });
        return;
      }

      if (modifier && event.key === ',') {
        event.preventDefault();
        state.openDialog('preferences');
        return;
      }

      if (modifier && event.key === 'Tab') {
        event.preventDefault();
        if (state.panes.length > 1 && pane) {
          const index = state.panes.findIndex((item) => item.id === pane.id);
          const nextIndex = event.shiftKey
            ? (index - 1 + state.panes.length) % state.panes.length
            : (index + 1) % state.panes.length;
          state.setActive(state.panes[nextIndex].id);
        }
        return;
      }

      if (modifier && event.shiftKey && event.key.toLowerCase() === 't') {
        event.preventDefault();
        if (state.themes.length === 0) return;
        const currentId = pane?.themeId ?? state.settings.defaultThemeId;
        const index = state.themes.findIndex((theme) => theme.meta.id === currentId);
        const nextTheme = state.themes[(index + 1) % state.themes.length];
        if (pane) {
          state.setPaneTheme(pane.id, nextTheme.meta.id);
        } else {
          state.setDefaultTheme(nextTheme.meta.id);
        }
        return;
      }

      if (modifier && (event.key === '=' || event.key === '+')) {
        event.preventDefault();
        if (!pane) return;
        if (pane.file.kind === 'pdf') {
          state.updatePane(pane.id, { zoom: clamp(pane.zoom + 0.1, 0.5, 3) });
        } else {
          const theme = selectThemeForPane(state, pane);
          const prefs = effectivePrefs(theme, state.settings.prefsByTheme[theme.meta.id]);
          state.setPrefs(theme.meta.id, { fontScale: clamp(prefs.fontScale + 0.05, 0.8, 1.8) });
        }
        return;
      }

      if (modifier && event.key === '-') {
        event.preventDefault();
        if (!pane) return;
        if (pane.file.kind === 'pdf') {
          state.updatePane(pane.id, { zoom: clamp(pane.zoom - 0.1, 0.5, 3) });
        } else {
          const theme = selectThemeForPane(state, pane);
          const prefs = effectivePrefs(theme, state.settings.prefsByTheme[theme.meta.id]);
          state.setPrefs(theme.meta.id, { fontScale: clamp(prefs.fontScale - 0.05, 0.8, 1.8) });
        }
        return;
      }

      if (modifier && event.key === '0') {
        event.preventDefault();
        if (!pane) return;
        if (pane.file.kind === 'pdf') {
          state.updatePane(pane.id, { zoom: 1 });
        } else {
          const theme = selectThemeForPane(state, pane);
          state.setPrefs(theme.meta.id, { fontScale: DEFAULT_READING_PREFS.fontScale });
        }
        return;
      }

      if (event.key === 'F11') {
        event.preventDefault();
        void platform.toggleFullscreen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="app" ref={appRef} data-appearance={activeTheme.meta.appearance}>
      <TitleBar />
      <main className="workspace">
        {initError ? (
          <div className="init-error">
            <div className="init-error-kicker">Startup issue</div>
            <h1>Doc Viewer could not load its library.</h1>
            <p>{initError}</p>
            <button
              type="button"
              className="button button-primary"
              onClick={() => window.location.reload()}
            >
              Try again
            </button>
          </div>
        ) : !ready ? (
          <div className="boot">
            <div className="boot-mark" />
            <span>Opening Doc Viewer</span>
          </div>
        ) : panes.length > 0 ? (
          <PaneGrid />
        ) : (
          <EmptyState />
        )}
      </main>

      {dragActive && <DropOverlay />}
      <Toasts />
      <PreferencesDialog />
      <AboutDialog />
      <ShortcutsDialog />
      <LicensesDialog />

      <input
        id="dv-file-input"
        data-testid="file-input"
        className="visually-hidden"
        type="file"
        multiple
        accept={[
          '.md', '.markdown', '.mdx', '.docx', '.xlsx', '.xls', '.ods', '.csv', '.tsv',
          '.pdf', '.xml', '.xsd', '.xsl', '.xslt', '.svg', '.html', '.htm', '.txt',
          '.text', '.log', '.json', '.jsonc', '.yaml', '.yml', '.toml', '.ini', '.cfg',
          '.conf', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.py', '.rs', '.go',
          '.java', '.c', '.h', '.cpp', '.hpp', '.cc', '.cs', '.css', '.scss', '.less',
          '.sh', '.bash', '.zsh', '.bat', '.cmd', '.ps1', '.sql', '.rb', '.php', '.swift',
          '.kt', '.lua', '.r', '.dart', '.vue', '.svelte', '.graphql', '.gql',
        ].join(',')}
      />
      <input
        id="dv-import-input"
        className="visually-hidden"
        type="file"
        accept=".json,.css,.txt,.md"
      />
    </div>
  );
}
