import { useEffect, useRef, useState } from 'react';
import {
  ArrowsOutSimple,
  CaretDown,
  ClockCounterClockwise,
  DownloadSimple,
  FileText,
  FolderOpen,
  GearSix,
  Highlighter,
  Info,
  ListBullets,
  MagnifyingGlass,
  Palette,
  Question,
  SidebarSimple,
  TextAa,
  X,
  Minus,
  Square,
  Copy,
  BookOpen,
} from '@phosphor-icons/react';

import { DEFAULT_READING_PREFS } from '../lib/defaults';
import { effectivePrefs } from '../lib/prefs';
import * as platform from '../lib/platform';
import { findTheme } from '../lib/themes';
import { clamp, shortcutLabel } from '../lib/utils';
import {
  selectActivePane,
  selectThemeForPane,
  useAppStore,
} from '../store/appStore';
import Menu, { type MenuItem } from './ui/Menu';
import ThemePopover from './ThemePopover';

export default function TitleBar() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const themeButtonRef = useRef<HTMLDivElement>(null);

  const panes = useAppStore((state) => state.panes);
  const activePane = useAppStore(selectActivePane);
  const recent = useAppStore((state) => state.recent);
  const dialog = useAppStore((state) => state.dialog);

  const activeTheme = useAppStore((state) => {
    const pane = selectActivePane(state);
    return pane
      ? selectThemeForPane(state, pane)
      : findTheme(state.themes, state.settings.defaultThemeId);
  });

  useEffect(() => {
    void platform.windowIsMaximized().then(setMaximized);
    let unlisten: (() => void) | undefined;
    void platform.onWindowResized(() => {
      void platform.windowIsMaximized().then(setMaximized);
    }).then((cleanup) => {
      unlisten = cleanup;
    });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    if (!themeOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!themeButtonRef.current?.contains(event.target as Node)) {
        setThemeOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [themeOpen]);

  useEffect(() => {
    if (dialog) {
      setThemeOpen(false);
      setOpenMenu(null);
    }
  }, [dialog]);

  const closeMenus = () => setOpenMenu(null);

  const openDocuments = () => {
    void platform.pickDocuments().then((files) => {
      void useAppStore.getState().openFiles(files);
    });
  };

  const exportTheme = () => {
    if (!activeTheme) return;
    void platform
      .saveTextFile(
        `${activeTheme.meta.id}.css`,
        activeTheme.rawCss,
        [{ name: 'Doc Viewer theme', extensions: ['css'] }],
      )
      .then((path) => {
        if (path) useAppStore.getState().toast(`Exported ${activeTheme.meta.name}.`, 'success');
      })
      .catch((error) => {
        useAppStore.getState().toast((error as Error).message, 'error');
      });
  };

  const adjustText = (direction: 1 | -1 | 0) => {
    const state = useAppStore.getState();
    const pane = selectActivePane(state);
    if (!pane) return;

    if (pane.file.kind === 'pdf') {
      const zoom =
        direction === 0 ? 1 : clamp(pane.zoom + direction * 0.1, 0.5, 3);
      state.updatePane(pane.id, { zoom });
      return;
    }

    const theme = selectThemeForPane(state, pane);
    const prefs = effectivePrefs(theme, state.settings.prefsByTheme[theme.meta.id]);
    const fontScale =
      direction === 0
        ? DEFAULT_READING_PREFS.fontScale
        : clamp(prefs.fontScale + direction * 0.05, 0.8, 1.8);
    state.setPrefs(theme.meta.id, { fontScale });
  };

  const nextTheme = () => {
    const state = useAppStore.getState();
    if (state.themes.length === 0) return;
    const currentId = activePane?.themeId ?? state.settings.defaultThemeId;
    const index = state.themes.findIndex((theme) => theme.meta.id === currentId);
    const next = state.themes[(index + 1) % state.themes.length];
    if (activePane) {
      state.setPaneTheme(activePane.id, next.meta.id);
    } else {
      state.setDefaultTheme(next.meta.id);
    }
  };

  const fileItems: MenuItem[] = [
    {
      label: 'Open Document…',
      shortcut: shortcutLabel('Ctrl+O'),
      icon: FolderOpen,
      onSelect: openDocuments,
    },
    { separator: true },
    ...(recent.length > 0
      ? recent.slice(0, 6).map((entry) => ({
          label: entry.name,
          hint: entry.ext.toUpperCase(),
          icon: FileText,
          onSelect: () => void useAppStore.getState().openRecent(entry),
        }))
      : [{ label: 'No recent files', disabled: true, icon: ClockCounterClockwise }]),
    { separator: true },
    {
      label: 'Close Pane',
      shortcut: shortcutLabel('Ctrl+W'),
      icon: X,
      disabled: !activePane,
      onSelect: () => {
        if (activePane) void useAppStore.getState().closePane(activePane.id);
      },
    },
    { separator: true },
    {
      label: 'Export Snapshot (JSON)',
      icon: DownloadSimple,
      onSelect: () => void useAppStore.getState().exportSnapshot('json'),
    },
    {
      label: 'Export Snapshot Bundle',
      icon: DownloadSimple,
      onSelect: () => void useAppStore.getState().exportSnapshot('zip'),
    },
    {
      label: 'Export Current Theme',
      icon: Palette,
      onSelect: exportTheme,
    },
    { separator: true },
    {
      label: 'Quit Doc Viewer',
      shortcut: shortcutLabel('Alt+F4'),
      icon: X,
      onSelect: () => void platform.windowClose(),
    },
  ];

  const viewItems: MenuItem[] = [
    {
      label: 'Toggle Outline',
      shortcut: shortcutLabel('Ctrl+B'),
      icon: ListBullets,
      checked: Boolean(activePane?.outlineOpen),
      disabled: !activePane,
      onSelect: () => {
        if (activePane) {
          useAppStore
            .getState()
            .updatePane(activePane.id, { outlineOpen: !activePane.outlineOpen });
        }
      },
    },
    {
      label: 'Toggle Highlights',
      shortcut: shortcutLabel('Ctrl+H'),
      icon: Highlighter,
      checked: Boolean(activePane?.highlightsOpen),
      disabled: !activePane,
      onSelect: () => {
        if (activePane) {
          useAppStore
            .getState()
            .updatePane(activePane.id, { highlightsOpen: !activePane.highlightsOpen });
        }
      },
    },
    {
      label: 'Find in Document',
      shortcut: shortcutLabel('Ctrl+F'),
      icon: MagnifyingGlass,
      disabled: !activePane,
      onSelect: () => {
        if (activePane) useAppStore.getState().updatePane(activePane.id, { findOpen: true });
      },
    },
    { separator: true },
    {
      label: 'Larger Text',
      shortcut: shortcutLabel('Ctrl+='),
      icon: TextAa,
      disabled: !activePane,
      onSelect: () => adjustText(1),
    },
    {
      label: 'Smaller Text',
      shortcut: shortcutLabel('Ctrl+-'),
      icon: TextAa,
      disabled: !activePane,
      onSelect: () => adjustText(-1),
    },
    {
      label: 'Reset Text Size',
      shortcut: shortcutLabel('Ctrl+0'),
      icon: TextAa,
      disabled: !activePane,
      onSelect: () => adjustText(0),
    },
    { separator: true },
    {
      label: 'Next Theme',
      shortcut: shortcutLabel('Ctrl+Shift+T'),
      icon: Palette,
      onSelect: nextTheme,
    },
    {
      label: 'Full Screen',
      shortcut: 'F11',
      icon: ArrowsOutSimple,
      onSelect: () => void platform.toggleFullscreen(),
    },
  ];

  const preferenceItems: MenuItem[] = [
    {
      label: 'Preferences…',
      shortcut: shortcutLabel('Ctrl+,'),
      icon: GearSix,
      onSelect: () => useAppStore.getState().openDialog('preferences'),
    },
    { separator: true },
    {
      label: 'Reading Settings',
      icon: BookOpen,
      onSelect: () => useAppStore.getState().openDialog('preferences', 'reading'),
    },
    {
      label: 'Themes',
      icon: Palette,
      onSelect: () => useAppStore.getState().openDialog('preferences', 'themes'),
    },
    {
      label: 'File Types',
      icon: FileText,
      onSelect: () => useAppStore.getState().openDialog('preferences', 'file-types'),
    },
    {
      label: 'Data & Snapshots',
      icon: DownloadSimple,
      onSelect: () => useAppStore.getState().openDialog('preferences', 'data'),
    },
  ];

  const helpItems: MenuItem[] = [
    {
      label: 'Keyboard Shortcuts',
      shortcut: 'F1',
      icon: Question,
      onSelect: () => useAppStore.getState().openDialog('shortcuts'),
    },
    {
      label: 'About Doc Viewer',
      icon: Info,
      onSelect: () => useAppStore.getState().openDialog('about'),
    },
    {
      label: 'Open Source Licenses',
      icon: FileText,
      onSelect: () => useAppStore.getState().openDialog('licenses'),
    },
    { separator: true },
    {
      label: 'Report an Issue',
      icon: SidebarSimple,
      onSelect: () =>
        void platform.openExternal('https://github.com/dayfornite/doc-viewer/issues'),
    },
  ];

  const anyOpen = openMenu !== null;

  return (
    <header className="titlebar">
      <div
        className="titlebar-brand"
        data-tauri-drag-region
        onDoubleClick={() => void platform.windowToggleMaximize()}
      >
        <span className="app-dot" />
        <span className="app-name">Doc Viewer</span>
      </div>

      <nav className="menubar" aria-label="Application menu">
        <Menu
          id="file"
          label="File"
          items={fileItems}
          open={openMenu === 'file'}
          anyOpen={anyOpen}
          onOpen={setOpenMenu}
          onClose={closeMenus}
        />
        <Menu
          id="view"
          label="View"
          items={viewItems}
          open={openMenu === 'view'}
          anyOpen={anyOpen}
          onOpen={setOpenMenu}
          onClose={closeMenus}
        />
        <Menu
          id="preferences"
          label="Preferences"
          items={preferenceItems}
          open={openMenu === 'preferences'}
          anyOpen={anyOpen}
          onOpen={setOpenMenu}
          onClose={closeMenus}
        />
        <Menu
          id="help"
          label="Help"
          items={helpItems}
          open={openMenu === 'help'}
          anyOpen={anyOpen}
          align="right"
          onOpen={setOpenMenu}
          onClose={closeMenus}
        />
      </nav>

      <div
        className="titlebar-drag"
        data-tauri-drag-region
        onDoubleClick={() => void platform.windowToggleMaximize()}
      />

      <div className="titlebar-right">
        <div className="theme-button-wrap" ref={themeButtonRef}>
          <button
            type="button"
            className={`theme-button ${themeOpen ? 'is-open' : ''}`}
            onClick={() => setThemeOpen((open) => !open)}
            title="Change theme"
            aria-haspopup="dialog"
            aria-expanded={themeOpen}
          >
            <span
              className="theme-button-dot"
              style={{ background: activeTheme.vars['--dv-accent'] }}
            />
            <span className="theme-button-label">{activeTheme.meta.name}</span>
            <CaretDown size={12} />
          </button>
          <ThemePopover open={themeOpen} onClose={() => setThemeOpen(false)} />
        </div>

        <div className="window-controls">
          <button
            type="button"
            className="window-control"
            aria-label="Minimize"
            title="Minimize"
            onClick={() => void platform.windowMinimize()}
          >
            <Minus size={12} />
          </button>
          <button
            type="button"
            className="window-control"
            aria-label={maximized ? 'Restore' : 'Maximize'}
            title={maximized ? 'Restore' : 'Maximize'}
            onClick={() => void platform.windowToggleMaximize()}
          >
            {maximized ? <Copy size={12} /> : <Square size={12} />}
          </button>
          <button
            type="button"
            className="window-control window-control-close"
            aria-label="Close"
            title="Close"
            onClick={() => void platform.windowClose()}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {panes.length > 1 && (
        <div className="pane-count" title={`${panes.length} open documents`}>
          {panes.length}
        </div>
      )}
    </header>
  );
}
