import {
  ArrowLeft,
  ArrowRight,
  ArrowsOutSimple,
  BookOpen,
  CaretDown,
  ClockCounterClockwise,
  Copy,
  DownloadSimple,
  FilePlus,
  FileText,
  FolderOpen,
  GearSix,
  Highlighter,
  Info,
  ListBullets,
  MagnifyingGlass,
  Minus,
  Palette,
  Printer,
  Question,
  SidebarSimple,
  Square,
  TextAa,
  X,
} from './ui/icons';
import { useEffect, useRef, useState } from 'react';

import {
  adjustSize,
  navigateHistory,
  nextTheme,
  openFind,
  printPane,
  toggleOutline,
  usesViewZoom,
} from '../app/actions';
import * as platform from '../lib/platform';
import { shortcutFor, type ShortcutId } from '../lib/shortcuts';
import { shortcutLabel } from '../lib/utils';
import { selectActivePane, selectDefaultTheme, selectThemeForPane, useAppStore } from '../store/appStore';
import ThemePopover from './ThemePopover';
import Menu, { type MenuItem } from './ui/Menu';

const MENU_ORDER = ['file', 'view', 'preferences', 'help'];

function keys(id: ShortcutId): string {
  return shortcutLabel(shortcutFor(id).keys);
}

export default function TitleBar() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const themeButtonRef = useRef<HTMLDivElement>(null);
  const menubarRef = useRef<HTMLElement>(null);

  const paneCount = useAppStore((state) => state.panes.length);
  const activePane = useAppStore(selectActivePane);
  const recent = useAppStore((state) => state.recent);
  const dialog = useAppStore((state) => state.dialog);
  const activeTheme = useAppStore((state) => {
    const pane = selectActivePane(state);
    return pane ? selectThemeForPane(state, pane) : selectDefaultTheme(state);
  });

  useEffect(() => {
    void platform.windowIsMaximized().then(setMaximized);
    let unlisten: (() => void) | undefined;
    void platform
      .onWindowResized(() => void platform.windowIsMaximized().then(setMaximized))
      .then((cleanup) => {
        unlisten = cleanup;
      });
    return () => unlisten?.();
  }, []);

  // Close menus on outside click, Escape, and window blur (U1).
  useEffect(() => {
    if (openMenu === null) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menubarRef.current?.contains(event.target as Node)) setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      const trigger = menubarRef.current?.querySelector<HTMLElement>('.menu-trigger.is-open');
      setOpenMenu(null);
      trigger?.focus();
    };
    const onBlur = () => setOpenMenu(null);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [openMenu]);

  useEffect(() => {
    if (!themeOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!themeButtonRef.current?.contains(event.target as Node)) setThemeOpen(false);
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
  const neighbour = (id: string, direction: -1 | 1) => {
    const index = MENU_ORDER.indexOf(id);
    const next = MENU_ORDER[(index + direction + MENU_ORDER.length) % MENU_ORDER.length];
    setOpenMenu(next);
    menubarRef.current?.querySelector<HTMLElement>(`[data-menu-id="${next}"]`)?.focus();
  };

  const exportTheme = () => {
    void platform
      .exportText('theme', `${activeTheme.meta.id}.css`, activeTheme.rawCss)
      .then((path) => {
        if (path) useAppStore.getState().toast(`Exported ${activeTheme.meta.name}.`, 'success');
      })
      .catch((error) => useAppStore.getState().toast((error as Error).message ?? String(error), 'error'));
  };

  const paneId = activePane?.id;
  const zoomWord = activePane && usesViewZoom(activePane) ? 'Zoom' : 'Text';

  const fileItems: MenuItem[] = [
    { label: 'New Text File', icon: FilePlus, onSelect: () => useAppStore.getState().newTextFile() },
    { label: 'Open Document…', shortcut: keys('open'), icon: FolderOpen, onSelect: () => void useAppStore.getState().pickAndOpen() },
    { separator: true },
    ...(recent.length > 0
      ? recent.slice(0, 8).map((entry) => ({
          label: entry.name,
          hint: entry.ext.toUpperCase(),
          icon: FileText,
          onSelect: () => void useAppStore.getState().openRecent(entry),
        }))
      : [{ label: 'No recent files', disabled: true, icon: ClockCounterClockwise }]),
    { separator: true },
    { label: 'Print…', shortcut: keys('print'), icon: Printer, disabled: !paneId, onSelect: () => paneId && printPane(paneId) },
    {
      label: 'Close Pane',
      shortcut: keys('close'),
      icon: X,
      disabled: !paneId,
      onSelect: () => paneId && void useAppStore.getState().requestClosePane(paneId),
    },
    { separator: true },
    { label: 'Export Snapshot (JSON)', icon: DownloadSimple, onSelect: () => void useAppStore.getState().exportSnapshot('json') },
    { label: 'Export Snapshot Bundle', icon: DownloadSimple, onSelect: () => void useAppStore.getState().exportSnapshot('zip') },
    { label: 'Export Current Theme', icon: Palette, onSelect: exportTheme },
    { separator: true },
    { label: 'Quit Doc Viewer', shortcut: keys('quit'), icon: X, onSelect: () => useAppStore.getState().requestQuitApp() },
  ];

  const viewItems: MenuItem[] = [
    {
      label: 'Toggle Outline',
      shortcut: keys('outline'),
      icon: ListBullets,
      checked: Boolean(activePane?.outlineOpen),
      disabled: !activePane || activePane.outline.length === 0,
      onSelect: () => paneId && toggleOutline(paneId),
    },
    {
      label: 'Toggle Highlights',
      shortcut: keys('highlights'),
      icon: Highlighter,
      checked: Boolean(activePane?.highlightsOpen),
      disabled: !paneId,
      onSelect: () =>
        activePane && useAppStore.getState().updatePane(activePane.id, { highlightsOpen: !activePane.highlightsOpen }),
    },
    { label: 'Find in Document', shortcut: keys('find'), icon: MagnifyingGlass, disabled: !paneId, onSelect: () => paneId && openFind(paneId) },
    { separator: true },
    { label: 'Back', shortcut: keys('back'), icon: ArrowLeft, disabled: !paneId, onSelect: () => paneId && navigateHistory(paneId, -1) },
    { label: 'Forward', shortcut: keys('forward'), icon: ArrowRight, disabled: !paneId, onSelect: () => paneId && navigateHistory(paneId, 1) },
    { separator: true },
    { label: `Larger ${zoomWord}`, shortcut: keys('larger'), icon: TextAa, disabled: !paneId, onSelect: () => paneId && adjustSize(paneId, 1) },
    { label: `Smaller ${zoomWord}`, shortcut: keys('smaller'), icon: TextAa, disabled: !paneId, onSelect: () => paneId && adjustSize(paneId, -1) },
    { label: `Reset ${zoomWord} Size`, shortcut: keys('reset'), icon: TextAa, disabled: !paneId, onSelect: () => paneId && adjustSize(paneId, 0) },
    { separator: true },
    { label: 'Next Theme', shortcut: keys('nextTheme'), icon: Palette, onSelect: nextTheme },
    { label: 'Full Screen', shortcut: keys('fullscreen'), icon: ArrowsOutSimple, onSelect: () => void platform.toggleFullscreen() },
  ];

  const open = (dialogName: 'preferences', tab?: string) => () => useAppStore.getState().openDialog(dialogName, tab);
  const preferenceItems: MenuItem[] = [
    { label: 'Preferences…', shortcut: keys('preferences'), icon: GearSix, onSelect: open('preferences') },
    { separator: true },
    { label: 'General', icon: GearSix, onSelect: open('preferences', 'general') },
    { label: 'Reading Settings', icon: BookOpen, onSelect: open('preferences', 'reading') },
    { label: 'Themes', icon: Palette, onSelect: open('preferences', 'themes') },
    { label: 'File Types', icon: FileText, onSelect: open('preferences', 'file-types') },
    { label: 'Data & Snapshots', icon: DownloadSimple, onSelect: open('preferences', 'data') },
  ];

  const helpItems: MenuItem[] = [
    { label: 'Keyboard Shortcuts', shortcut: keys('help'), icon: Question, onSelect: () => useAppStore.getState().openDialog('shortcuts') },
    { label: 'About Doc Viewer', icon: Info, onSelect: () => useAppStore.getState().openDialog('about') },
    { label: 'Open Source Licenses', icon: FileText, onSelect: () => useAppStore.getState().openDialog('licenses') },
    { separator: true },
    {
      label: 'Report an Issue',
      icon: SidebarSimple,
      onSelect: () => void platform.openExternal('https://github.com/GustavBlack/doc-viewer/issues'),
    },
  ];

  const anyOpen = openMenu !== null;
  const menus: Array<[string, string, MenuItem[], 'left' | 'right']> = [
    ['file', 'File', fileItems, 'left'],
    ['view', 'View', viewItems, 'left'],
    ['preferences', 'Preferences', preferenceItems, 'left'],
    ['help', 'Help', helpItems, 'right'],
  ];

  return (
    <header className="titlebar">
      {/* Tauri's drag script toggles maximize on double-click itself (U16). */}
      <div className="titlebar-brand" data-tauri-drag-region="deep">
        <span className="app-dot" />
        <span className="app-name">Doc Viewer</span>
      </div>

      <nav className="menubar" aria-label="Application menu" ref={menubarRef}>
        {menus.map(([id, label, items, align]) => (
          <Menu
            key={id}
            id={id}
            label={label}
            items={items}
            open={openMenu === id}
            anyOpen={anyOpen}
            align={align}
            onOpen={setOpenMenu}
            onClose={closeMenus}
            onNeighbour={neighbour}
          />
        ))}
      </nav>

      <div className="titlebar-drag" data-tauri-drag-region />

      <div className="titlebar-right">
        {paneCount > 1 && (
          <span className="pane-count" title={`${paneCount} open documents`}>
            {paneCount}
          </span>
        )}
        <div className="theme-button-wrap" ref={themeButtonRef}>
          <button
            type="button"
            className={`theme-button ${themeOpen ? 'is-open' : ''}`}
            onClick={() => setThemeOpen((value) => !value)}
            title="Change theme"
            aria-haspopup="dialog"
            aria-expanded={themeOpen}
          >
            <span className="theme-button-dot" style={{ background: activeTheme.vars['--dv-accent'] }} />
            <span className="theme-button-label">{activeTheme.meta.name}</span>
            <CaretDown size={12} />
          </button>
          <ThemePopover open={themeOpen} onClose={() => setThemeOpen(false)} />
        </div>

        <div className="window-controls">
          <button type="button" className="window-control" aria-label="Minimize" title="Minimize" onClick={() => void platform.windowMinimize()}>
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
    </header>
  );
}
