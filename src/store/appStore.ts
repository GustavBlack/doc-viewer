import { create } from 'zustand';

import {
  DEFAULT_SETTINGS,
  EXTENSION_THEME_DEFAULTS,
} from '../lib/defaults';
import { groupForKind } from '../lib/files';
import * as platform from '../lib/platform';
import { effectivePrefs } from '../lib/prefs';
import { findTheme, loadBuiltinThemes, parseThemeCss, sanitizeThemeCss } from '../lib/themes';
import type {
  DocFile,
  HistoryRecord,
  Pane,
  ReadingPrefs,
  RecentEntry,
  Settings,
  Snapshot,
  StorageInfo,
  ThemeDef,
  ToastMessage,
} from '../lib/types';
import { clamp, debounce, uid } from '../lib/utils';

export type DialogName = 'preferences' | 'about' | 'shortcuts' | 'licenses' | null;

interface SessionPane {
  path: string;
  themeId: string;
  scrollRatio: number;
  zoom: number;
  pdfPage: number;
}

interface SessionData {
  panes: SessionPane[];
  activeIndex: number;
}

interface AppStore {
  ready: boolean;
  initError: string | null;
  settings: Settings;
  themes: ThemeDef[];
  customThemes: ThemeDef[];
  panes: Pane[];
  activeId: string | null;
  recent: RecentEntry[];
  toasts: ToastMessage[];
  storage: StorageInfo | null;
  dialog: DialogName;
  dialogTab: string | null;
  themeWarnings: string[];

  init(): Promise<void>;
  openFiles(files: DocFile[]): Promise<void>;
  openPaths(paths: string[]): Promise<void>;
  openRecent(entry: RecentEntry): Promise<void>;
  closePane(id: string): Promise<void>;
  setActive(id: string): void;
  setPaneTheme(id: string, themeId: string): void;
  updatePane(id: string, patch: Partial<Pane>): void;
  setHighlights(id: string, highlights: Pane['highlights']): void;
  addHighlight(id: string, highlight: Pane['highlights'][number]): void;
  removeHighlight(id: string, highlightId: string): void;
  setOutline(id: string, outline: Pane['outline']): void;
  setStats(id: string, stats: Pane['stats']): void;

  setSettings(patch: Partial<Settings>): void;
  setPrefs(themeId: string, patch: Partial<ReadingPrefs>): void;
  resetPrefs(themeId: string): void;
  setExtensionTheme(group: string, themeId: string): void;
  setDefaultTheme(themeId: string): void;

  importTheme(css: string): Promise<void>;
  deleteTheme(themeId: string): Promise<void>;
  clearHistory(): Promise<void>;
  exportSnapshot(format: 'json' | 'zip'): Promise<void>;
  importSnapshot(): Promise<void>;
  refreshStorage(): Promise<void>;

  toast(message: string, tone?: ToastMessage['tone']): void;
  dismissToast(id: string): void;
  openDialog(dialog: DialogName, tab?: string): void;
  closeDialog(): void;
}

const SETTINGS_KEY = 'settings';
const RECENT_KEY = 'recent';
const SESSION_KEY = 'session';

const historyTimers = new Map<string, ReturnType<typeof setTimeout>>();
const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

function validThemeId(id: string | undefined, themes: ThemeDef[]): string {
  if (id && themes.some((theme) => theme.meta.id === id)) return id;
  if (themes.some((theme) => theme.meta.id === 'warm-ink')) return 'warm-ink';
  return themes[0]?.meta.id ?? 'warm-ink';
}

function normalizeSettings(raw: unknown, themes: ThemeDef[]): Settings {
  const base = structuredClone(DEFAULT_SETTINGS);
  if (!raw || typeof raw !== 'object') return base;

  const incoming = raw as Partial<Settings>;
  const merged: Settings = {
    ...base,
    ...incoming,
    version: 1,
    extensionThemes: {
      ...base.extensionThemes,
      ...(incoming.extensionThemes ?? {}),
    },
    prefsByTheme: { ...(incoming.prefsByTheme ?? {}) },
    recentLimit: clamp(Number(incoming.recentLimit) || base.recentLimit, 5, 50),
    outlineWidth: clamp(Number(incoming.outlineWidth) || base.outlineWidth, 180, 400),
  };

  merged.defaultThemeId = validThemeId(merged.defaultThemeId, themes);
  for (const group of Object.keys(merged.extensionThemes)) {
    merged.extensionThemes[group] = validThemeId(merged.extensionThemes[group], themes);
  }

  return merged;
}

function normalizeRecent(raw: unknown): RecentEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is RecentEntry => {
      if (!entry || typeof entry !== 'object') return false;
      const candidate = entry as Partial<RecentEntry>;
      return typeof candidate.path === 'string' && typeof candidate.name === 'string';
    })
    .slice(0, 50);
}

function defaultOutlineOpen(kind: DocFile['kind']): boolean {
  return kind === 'markdown' || kind === 'docx' || kind === 'pdf' || kind === 'html';
}

function makePane(file: DocFile, themeId: string, history: HistoryRecord | null): Pane {
  return {
    id: uid(),
    file,
    themeId,
    outlineOpen: defaultOutlineOpen(file.kind),
    highlightsOpen: false,
    findOpen: false,
    highlights: history?.highlights ?? [],
    outline: [],
    stats: history?.stats ?? {},
    scrollRatio: history?.scrollRatio ?? 0,
    zoom: history?.zoom ?? 1,
    pdfPage: history?.pdfPage ?? 1,
    reloadNonce: 0,
    loading: true,
    error: null,
  };
}

function historyRecordFor(pane: Pane): HistoryRecord {
  return {
    key: pane.file.key,
    fileName: pane.file.name,
    path: pane.file.path,
    kind: pane.file.kind,
    size: pane.file.size,
    modified: pane.file.modified,
    lastOpened: Date.now(),
    scrollRatio: pane.scrollRatio,
    zoom: pane.zoom,
    pdfPage: pane.pdfPage,
    highlights: pane.highlights,
    stats: pane.stats,
  };
}

const persistSettings = debounce((settings: Settings) => {
  void platform.storeSet(SETTINGS_KEY, settings);
}, 250);

const persistRecent = debounce((recent: RecentEntry[]) => {
  void platform.storeSet(RECENT_KEY, recent);
}, 300);

export const useAppStore = create<AppStore>((set, get) => {
  const scheduleHistory = (paneId: string) => {
    const existing = historyTimers.get(paneId);
    if (existing) clearTimeout(existing);
    historyTimers.set(
      paneId,
      setTimeout(() => {
        historyTimers.delete(paneId);
        const pane = get().panes.find((item) => item.id === paneId);
        if (!pane) return;
        void platform.historyPut(pane.file.key, historyRecordFor(pane)).catch(() => {
          // History writes are best-effort; the viewer keeps working.
        });
      }, 600),
    );
  };

  const saveSessionNow = () => {
    const state = get();
    const session: SessionData = {
      panes: state.panes.map((pane) => ({
        path: pane.file.path,
        themeId: pane.themeId,
        scrollRatio: pane.scrollRatio,
        zoom: pane.zoom,
        pdfPage: pane.pdfPage,
      })),
      activeIndex: Math.max(
        0,
        state.panes.findIndex((pane) => pane.id === state.activeId),
      ),
    };
    void platform.storeSet(SESSION_KEY, session);
  };

  const addRecent = (file: DocFile) => {
    const state = get();
    const entry: RecentEntry = {
      path: file.path,
      name: file.name,
      ext: file.ext,
      kind: file.kind,
      key: file.key,
      openedAt: Date.now(),
      size: file.size,
      modified: file.modified,
    };
    const next = [
      entry,
      ...state.recent.filter((item) => item.path !== file.path),
    ].slice(0, state.settings.recentLimit);
    set({ recent: next });
    persistRecent(next);
  };

  const flushHistory = (paneId: string) => {
    const timer = historyTimers.get(paneId);
    if (timer) {
      clearTimeout(timer);
      historyTimers.delete(paneId);
    }
    const pane = get().panes.find((item) => item.id === paneId);
    if (!pane) return Promise.resolve();
    return platform.historyPut(pane.file.key, historyRecordFor(pane)).catch(() => undefined);
  };

  return {
    ready: false,
    initError: null,
    settings: structuredClone(DEFAULT_SETTINGS),
    themes: [],
    customThemes: [],
    panes: [],
    activeId: null,
    recent: [],
    toasts: [],
    storage: null,
    dialog: null,
    dialogTab: null,
    themeWarnings: [],

    async init() {
      if (get().ready) return;

      try {
        const builtin = loadBuiltinThemes();
        const warnings = [...builtin.warnings];
        const themes = [...builtin.themes];
        const customThemes: ThemeDef[] = [];

        try {
          const customFiles = await platform.customThemesList();
          for (const file of customFiles) {
            try {
              const parsed = parseThemeCss(file.css, false);
              if (themes.some((theme) => theme.meta.id === parsed.theme.meta.id)) {
                warnings.push(
                  `${file.file_name}: theme id "${parsed.theme.meta.id}" collides with a built-in theme.`,
                );
                continue;
              }
              themes.push(parsed.theme);
              customThemes.push(parsed.theme);
              warnings.push(...parsed.warnings.map((warning) => `${file.file_name}: ${warning}`));
            } catch (error) {
              warnings.push(`${file.file_name}: ${(error as Error).message}`);
            }
          }
        } catch (error) {
          warnings.push(`Could not read custom themes: ${(error as Error).message}`);
        }

        themes.sort((left, right) => {
          if (left.meta.order !== right.meta.order) return left.meta.order - right.meta.order;
          return left.meta.name.localeCompare(right.meta.name);
        });

        const storedSettings = await platform.storeGet<Settings>(SETTINGS_KEY);
        const settings = normalizeSettings(storedSettings, themes);
        const storedRecent = await platform.storeGet<RecentEntry[]>(RECENT_KEY);
        const recent = normalizeRecent(storedRecent).slice(0, settings.recentLimit);

        const panes: Pane[] = [];
        let activeId: string | null = null;

        if (settings.restoreSession && platform.IS_TAURI) {
          const session = await platform.storeGet<SessionData>(SESSION_KEY);
          if (session && Array.isArray(session.panes)) {
            for (const saved of session.panes) {
              const files = await platform.statPaths([saved.path]);
              const file = files[0];
              if (!file) continue;
              const history = await platform.historyGet(file.key).catch(() => null);
              const pane = makePane(file, validThemeId(saved.themeId, themes), history);
              pane.scrollRatio = clamp(saved.scrollRatio ?? 0, 0, 1);
              pane.zoom = clamp(saved.zoom ?? 1, 0.5, 3);
              pane.pdfPage = Math.max(1, saved.pdfPage ?? 1);
              panes.push(pane);
            }
            const activeIndex = clamp(session.activeIndex ?? 0, 0, Math.max(0, panes.length - 1));
            activeId = panes[activeIndex]?.id ?? null;
          }
        }

        let storage: StorageInfo | null = null;
        try {
          storage = await platform.storageInfo();
        } catch {
          storage = null;
        }

        set({
          ready: true,
          settings,
          themes,
          customThemes,
          recent,
          panes,
          activeId,
          storage,
          themeWarnings: warnings,
          initError: null,
        });

        if (warnings.length > 0) {
          get().toast(`${warnings.length} theme warning(s). See Preferences > Themes.`, 'info');
        }
      } catch (error) {
        set({
          ready: true,
          initError: (error as Error).message,
        });
      }
    },

    async openFiles(files) {
      if (files.length === 0) return;
      const state = get();
      const existing = new Map(state.panes.map((pane) => [pane.file.path, pane.id]));
      const created: Pane[] = [];

      for (const file of files) {
        const alreadyOpen = existing.get(file.path);
        if (alreadyOpen) {
          set({ activeId: alreadyOpen });
          continue;
        }

        const group = groupForKind(file.kind);
        const themeId = validThemeId(
          state.settings.extensionThemes[group] ?? state.settings.defaultThemeId,
          state.themes,
        );
        const history = await platform.historyGet(file.key).catch(() => null);
        const pane = makePane(file, themeId, history);
        created.push(pane);
        existing.set(file.path, pane.id);
      }

      if (created.length === 0) return;

      set((current) => ({
        panes: [...current.panes, ...created],
        activeId: created[created.length - 1].id,
      }));

      for (const pane of created) {
        addRecent(pane.file);
        scheduleHistory(pane.id);
      }

      saveSessionNow();
      await platform.growWindowForPanes(get().panes.length);
      void platform.setNativeTheme(
        findTheme(get().themes, get().settings.defaultThemeId).meta.appearance,
      );
    },

    async openPaths(paths) {
      const files = await platform.statPaths(paths);
      await get().openFiles(files);
    },

    async openRecent(entry) {
      if (!platform.IS_TAURI) {
        get().toast('Recent files reopen in the desktop app. Choose the file in the browser.', 'info');
        return;
      }
      const files = await platform.statPaths([entry.path]);
      if (files.length === 0) {
        get().toast(`Could not find ${entry.name}. It may have moved.`, 'error');
        return;
      }
      await get().openFiles(files);
    },

    async closePane(id) {
      const state = get();
      const index = state.panes.findIndex((pane) => pane.id === id);
      if (index < 0) return;

      await flushHistory(id);

      const panes = state.panes.filter((pane) => pane.id !== id);
      let activeId = state.activeId;
      if (activeId === id) {
        activeId = panes[Math.min(index, panes.length - 1)]?.id ?? null;
      }
      set({ panes, activeId });
      saveSessionNow();
    },

    setActive(id) {
      if (get().activeId === id) return;
      set({ activeId: id });
      saveSessionNow();
    },

    setPaneTheme(id, themeId) {
      const state = get();
      const theme = findTheme(state.themes, themeId);
      const pane = state.panes.find((item) => item.id === id);
      if (!pane) return;

      set({
        panes: state.panes.map((item) =>
          item.id === id ? { ...item, themeId: theme.meta.id } : item,
        ),
      });

      if (state.settings.rememberThemePerType) {
        const group = groupForKind(pane.file.kind);
        const settings = {
          ...state.settings,
          extensionThemes: {
            ...state.settings.extensionThemes,
            [group]: theme.meta.id,
          },
        };
        set({ settings });
        persistSettings(settings);
      }

      void platform.setNativeTheme(theme.meta.appearance);
      saveSessionNow();
    },

    updatePane(id, patch) {
      const state = get();
      const pane = state.panes.find((item) => item.id === id);
      if (!pane) return;

      set({
        panes: state.panes.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      });

      if (
        'scrollRatio' in patch ||
        'zoom' in patch ||
        'pdfPage' in patch ||
        'stats' in patch ||
        'highlights' in patch
      ) {
        scheduleHistory(id);
      }
      if ('scrollRatio' in patch || 'zoom' in patch || 'pdfPage' in patch) {
        saveSessionNow();
      }
    },

    setHighlights(id, highlights) {
      get().updatePane(id, { highlights });
    },

    addHighlight(id, highlight) {
      const pane = get().panes.find((item) => item.id === id);
      if (!pane) return;
      get().updatePane(id, { highlights: [...pane.highlights, highlight] });
    },

    removeHighlight(id, highlightId) {
      const pane = get().panes.find((item) => item.id === id);
      if (!pane) return;
      get().updatePane(id, {
        highlights: pane.highlights.filter((highlight) => highlight.id !== highlightId),
      });
    },

    setOutline(id, outline) {
      const pane = get().panes.find((item) => item.id === id);
      if (!pane) return;
      const shouldOpen =
        pane.outlineOpen && outline.length > 0
          ? true
          : outline.length > 2 && defaultOutlineOpen(pane.file.kind);
      set({
        panes: get().panes.map((item) =>
          item.id === id
            ? {
                ...item,
                outline,
                outlineOpen: shouldOpen,
              }
            : item,
        ),
      });
    },

    setStats(id, stats) {
      get().updatePane(id, { stats });
    },

    setSettings(patch) {
      const state = get();
      const settings: Settings = {
        ...state.settings,
        ...patch,
        extensionThemes: {
          ...state.settings.extensionThemes,
          ...(patch.extensionThemes ?? {}),
        },
        prefsByTheme: patch.prefsByTheme ?? state.settings.prefsByTheme,
      };
      set({ settings });
      persistSettings(settings);
    },

    setPrefs(themeId, patch) {
      const state = get();
      const existing = state.settings.prefsByTheme[themeId] ?? {};
      const settings: Settings = {
        ...state.settings,
        prefsByTheme: {
          ...state.settings.prefsByTheme,
          [themeId]: { ...existing, ...patch },
        },
      };
      set({ settings });
      persistSettings(settings);
    },

    resetPrefs(themeId) {
      const state = get();
      const prefsByTheme = { ...state.settings.prefsByTheme };
      delete prefsByTheme[themeId];
      const settings = { ...state.settings, prefsByTheme };
      set({ settings });
      persistSettings(settings);
    },

    setExtensionTheme(group, themeId) {
      const state = get();
      const settings: Settings = {
        ...state.settings,
        extensionThemes: {
          ...state.settings.extensionThemes,
          [group]: validThemeId(themeId, state.themes),
        },
      };
      set({ settings });
      persistSettings(settings);
    },

    setDefaultTheme(themeId) {
      const state = get();
      const settings = {
        ...state.settings,
        defaultThemeId: validThemeId(themeId, state.themes),
      };
      set({ settings });
      persistSettings(settings);
    },

    async importTheme(css) {
      const state = get();
      const canonical = sanitizeThemeCss(css);
      const parsed = parseThemeCss(canonical, false);
      const theme = parsed.theme;

      if (theme.meta.builtin || state.themes.some((item) => item.meta.builtin && item.meta.id === theme.meta.id)) {
        throw new Error('That theme id belongs to a built-in theme. Choose a different id.');
      }

      await platform.saveCustomTheme(theme.meta.id, canonical);
      const customThemes = [
        ...state.customThemes.filter((item) => item.meta.id !== theme.meta.id),
        theme,
      ];
      const themes = [
        ...state.themes.filter((item) => item.meta.id !== theme.meta.id),
        theme,
      ].sort((left, right) => {
        if (left.meta.order !== right.meta.order) return left.meta.order - right.meta.order;
        return left.meta.name.localeCompare(right.meta.name);
      });

      set({ customThemes, themes });
      get().toast(`Imported ${theme.meta.name}.`, 'success');
      void get().refreshStorage();
    },

    async deleteTheme(themeId) {
      const state = get();
      const theme = state.themes.find((item) => item.meta.id === themeId);
      if (!theme) return;
      if (theme.meta.builtin) {
        throw new Error('Built-in themes cannot be deleted.');
      }

      await platform.deleteCustomTheme(themeId);
      const themes = state.themes.filter((item) => item.meta.id !== themeId);
      const customThemes = state.customThemes.filter((item) => item.meta.id !== themeId);

      const extensionThemes = { ...state.settings.extensionThemes };
      for (const group of Object.keys(extensionThemes)) {
        if (extensionThemes[group] === themeId) {
          extensionThemes[group] = EXTENSION_THEME_DEFAULTS[group] ?? 'warm-ink';
        }
      }
      const defaultThemeId =
        state.settings.defaultThemeId === themeId ? 'warm-ink' : state.settings.defaultThemeId;
      const settings = { ...state.settings, extensionThemes, defaultThemeId };

      set({
        themes,
        customThemes,
        settings,
        panes: state.panes.map((pane) =>
          pane.themeId === themeId ? { ...pane, themeId: defaultThemeId } : pane,
        ),
      });
      persistSettings(settings);
      get().toast(`Deleted ${theme.meta.name}.`, 'success');
      void get().refreshStorage();
    },

    async clearHistory() {
      const count = await platform.historyClear();
      const panes = get().panes.map((pane) => ({ ...pane, highlights: [] }));
      set({ panes });
      get().toast(`Cleared ${count} reading history record(s).`, 'success');
      void get().refreshStorage();
    },

    async exportSnapshot(format) {
      const state = get();
      const history = await platform.historyExportAll();
      const snapshot: Snapshot = {
        format: 'docviewer-snapshot',
        version: 1,
        exportedAt: new Date().toISOString(),
        appVersion: await platform.getAppVersion(),
        settings: state.settings,
        history,
        recent: state.recent,
        themes: state.customThemes.map((theme) => ({
          id: theme.meta.id,
          name: theme.meta.name,
          css: theme.rawCss,
        })),
      };

      const date = new Date().toISOString().slice(0, 10);
      if (format === 'json') {
        const path = await platform.saveTextFile(
          `snapshot-export-${date}.docv.json`,
          JSON.stringify(snapshot, null, 2),
          [{ name: 'Doc Viewer snapshot', extensions: ['json'] }],
        );
        if (path) get().toast('Snapshot exported.', 'success');
      } else {
        const path = await platform.saveSnapshotZip(
          `snapshot-export-${date}.zip`,
          JSON.stringify(snapshot, null, 2),
          snapshot.themes.map((theme) => ({
            file_name: `${theme.id}.css`,
            css: theme.css,
          })),
        );
        if (path) get().toast('Snapshot bundle exported.', 'success');
      }
    },

    async importSnapshot() {
      const imported = await platform.pickTextImportFile();
      if (!imported) return;

      let snapshot: Snapshot;
      try {
        snapshot = JSON.parse(imported.contents) as Snapshot;
      } catch (error) {
        throw new Error(`That snapshot is not valid JSON: ${(error as Error).message}`, {
          cause: error,
        });
      }

      if (snapshot.format !== 'docviewer-snapshot' || snapshot.version !== 1) {
        throw new Error('That file is not a Doc Viewer snapshot (version 1).');
      }

      const state = get();
      let importedThemes = 0;
      for (const theme of snapshot.themes ?? []) {
        try {
          const canonical = sanitizeThemeCss(theme.css);
          const parsed = parseThemeCss(canonical, false);
          if (state.themes.some((item) => item.meta.builtin && item.meta.id === parsed.theme.meta.id)) {
            continue;
          }
          await platform.saveCustomTheme(parsed.theme.meta.id, canonical);
          importedThemes += 1;
        } catch {
          // Skip invalid themes rather than aborting a good snapshot.
        }
      }

      const importedHistory = await platform.historyImport(snapshot.history ?? []);
      const customFiles = await platform.customThemesList();
      const customThemes: ThemeDef[] = [];
      const themes = [...state.themes.filter((theme) => theme.meta.builtin)];

      for (const file of customFiles) {
        try {
          const parsed = parseThemeCss(file.css, false);
          if (themes.some((theme) => theme.meta.id === parsed.theme.meta.id)) continue;
          themes.push(parsed.theme);
          customThemes.push(parsed.theme);
        } catch {
          // Ignore broken custom theme files.
        }
      }

      themes.sort((left, right) => {
        if (left.meta.order !== right.meta.order) return left.meta.order - right.meta.order;
        return left.meta.name.localeCompare(right.meta.name);
      });

      const settings = normalizeSettings(snapshot.settings, themes);
      const recent = normalizeRecent(snapshot.recent).slice(0, settings.recentLimit);

      set({ settings, recent, themes, customThemes });
      persistSettings(settings);
      persistRecent(recent);
      void get().refreshStorage();

      get().toast(
        `Snapshot imported: ${importedHistory} history record(s), ${importedThemes} theme(s).`,
        'success',
      );
    },

    async refreshStorage() {
      try {
        const storage = await platform.storageInfo();
        set({ storage });
      } catch {
        set({ storage: null });
      }
    },

    toast(message, tone = 'info') {
      const id = uid();
      set((state) => ({ toasts: [...state.toasts, { id, message, tone }] }));
      const timer = setTimeout(() => {
        toastTimers.delete(id);
        set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
      }, tone === 'error' ? 8000 : 4500);
      toastTimers.set(id, timer);
    },

    dismissToast(id) {
      const timer = toastTimers.get(id);
      if (timer) clearTimeout(timer);
      toastTimers.delete(id);
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
    },

    openDialog(dialog, tab) {
      set({ dialog, dialogTab: tab ?? null });
    },

    closeDialog() {
      set({ dialog: null, dialogTab: null });
    },
  };
});

export function selectActivePane(state: AppStore): Pane | null {
  return state.panes.find((pane) => pane.id === state.activeId) ?? null;
}

export function selectThemeForPane(state: AppStore, pane: Pane): ThemeDef {
  return findTheme(state.themes, pane.themeId);
}

export function selectPrefsForPane(state: AppStore, pane: Pane): ReadingPrefs {
  const theme = selectThemeForPane(state, pane);
  return effectivePrefs(theme, state.settings.prefsByTheme[theme.meta.id]);
}
