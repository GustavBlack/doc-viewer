import { create } from 'zustand';

import { t } from '../i18n';
import {
  APP_VERSION,
  AUTO_SCROLL_SPEEDS,
  DEFAULT_SETTINGS,
  FONT_STACKS,
  SUGGESTED_THEME_PAIRINGS,
} from '../lib/defaults';
import { getDocAdapter } from '../lib/docRegistry';
import { applyLineEnding, type LineEnding } from '../lib/editor';
import { displayPath, folderOf, groupForKind, isEditableFile, isNewFile, newTextFile as makeNewTextFile } from '../lib/files';
import * as platform from '../lib/platform';
import { effectivePrefs } from '../lib/prefs';
import { findTheme, loadBuiltinThemes, parseThemeCss, sanitizeThemeCss } from '../lib/themes';
import type {
  DocFile,
  Highlight,
  HighlightColor,
  HistoryRecord,
  Pane,
  ReadingPrefs,
  RecentEntry,
  Settings,
  Snapshot,
  StorageInfo,
  ThemeDef,
  ToastAction,
  ToastMessage,
  UnsavedPrompt,
} from '../lib/types';
import { clamp, debounce, uid } from '../lib/utils';

export type DialogName = 'preferences' | 'about' | 'shortcuts' | 'licenses' | null;

interface AppStore {
  ready: boolean;
  initError: string | null;
  settings: Settings;
  themes: ThemeDef[];
  customThemes: ThemeDef[];
  panes: Pane[];
  activeId: string | null;
  recent: RecentEntry[];
  lastSession: string[];
  toasts: ToastMessage[];
  storage: StorageInfo | null;
  dialog: DialogName;
  dialogTab: string | null;
  themeWarnings: string[];
  lastHighlightColor: HighlightColor;
  systemDark: boolean;
  unsavedPrompt: UnsavedPrompt | null;

  init(): Promise<void>;
  openFiles(files: DocFile[]): Promise<void>;
  openPaths(paths: string[]): Promise<void>;
  openPicked(result: platform.StatResult): Promise<void>;
  pickAndOpen(): Promise<void>;
  openRecent(entry: RecentEntry): Promise<void>;
  removeRecent(path: string): Promise<void>;
  clearRecent(): void;
  reopenLastSession(): Promise<void>;
  reportFailures(failures: platform.OpenFailure[]): void;
  closePane(id: string): Promise<void>;
  requestClosePane(id: string): Promise<void>;
  requestCloseApp(): void;
  requestQuitApp(): void;
  resolveUnsavedPrompt(action: 'save' | 'discard' | 'cancel'): Promise<void>;
  hasUnsavedChanges(): boolean;
  newTextFile(): void;
  toggleEdit(id: string): void;
  setDraft(id: string, draft: string, dirty: boolean): void;
  savePane(id: string): Promise<boolean>;
  setActive(id: string): void;
  setPaneTheme(id: string, themeId: string): void;
  updatePane(id: string, patch: Partial<Pane>): void;
  reloadPane(id: string): void;
  touchHistory(id: string): void;
  setHighlights(id: string, highlights: Highlight[]): void;
  addHighlight(id: string, highlight: Highlight): void;
  updateHighlight(id: string, highlightId: string, patch: Partial<Highlight>): void;
  removeHighlight(id: string, highlightId: string): void;
  setOutline(id: string, outline: Pane['outline']): void;
  setStats(id: string, stats: Pane['stats']): void;

  setSettings(patch: Partial<Settings>): void;
  setPrefs(themeId: string, patch: Partial<ReadingPrefs>): void;
  setGlobalPrefs(patch: Partial<ReadingPrefs>): void;
  applyPrefsToAllThemes(themeId: string): void;
  resetPrefs(themeId: string): void;
  setExtensionTheme(group: string, themeId: string | null): void;
  applySuggestedPairings(): void;
  setDefaultTheme(themeId: string): void;
  setSystemDark(dark: boolean): void;

  importTheme(css: string): Promise<void>;
  deleteTheme(themeId: string): Promise<void>;
  clearHistory(): Promise<void>;
  exportSnapshot(format: 'json' | 'zip'): Promise<void>;
  importSnapshot(): Promise<void>;
  refreshStorage(): Promise<void>;

  toast(message: string, tone?: ToastMessage['tone'], action?: ToastAction): void;
  dismissToast(id: string): void;
  openDialog(dialog: DialogName, tab?: string): void;
  closeDialog(): void;
}

const SETTINGS_KEY = 'settings';
const RECENT_KEY = 'recent';
/** Each window records its own panes; `sessionPaths` merges them on start-up. */
const SESSION_KEY = `session-${platform.windowLabel()}`;

const historyTimers = new Map<string, ReturnType<typeof setTimeout>>();
const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();
const savingPanes = new Set<string>();

function validThemeId(id: string | undefined | null, themes: ThemeDef[]): string {
  if (id && themes.some((theme) => theme.meta.id === id)) return id;
  if (themes.some((theme) => theme.meta.id === 'warm-ink')) return 'warm-ink';
  return themes[0]?.meta.id ?? 'warm-ink';
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function normalizeSettings(raw: unknown, themes: ThemeDef[]): Settings {
  const base = structuredClone(DEFAULT_SETTINGS);
  if (!raw || typeof raw !== 'object') return base;

  const incoming = raw as Partial<Settings>;
  const merged: Settings = {
    ...base,
    ...incoming,
    version: 2,
    extensionThemes: { ...(incoming.extensionThemes ?? {}) },
    globalPrefs: { ...(incoming.globalPrefs ?? {}) },
    prefsByTheme: { ...(incoming.prefsByTheme ?? {}) },
    recentLimit: clamp(Number(incoming.recentLimit) || base.recentLimit, 5, 50),
    outlineWidth: clamp(Number(incoming.outlineWidth) || base.outlineWidth, 180, 400),
    autoScrollSpeed: oneOf(incoming.autoScrollSpeed, AUTO_SCROLL_SPEEDS, base.autoScrollSpeed),
    shellTheme: oneOf(incoming.shellTheme, ['default', 'active-document'] as const, base.shellTheme),
    uiDensity: oneOf(incoming.uiDensity, ['compact', 'standard', 'large'] as const, base.uiDensity),
    appearanceMode: oneOf(incoming.appearanceMode, ['manual', 'system'] as const, base.appearanceMode),
    smoothScroll: incoming.smoothScroll ?? base.smoothScroll,
    animations: incoming.animations ?? base.animations,
    showStatusBar: incoming.showStatusBar ?? base.showStatusBar,
    rememberThemePerType: incoming.rememberThemePerType ?? base.rememberThemePerType,
    autoReload: Boolean(incoming.autoReload),
  };

  merged.defaultThemeId = validThemeId(merged.defaultThemeId, themes);
  merged.lightThemeId = validThemeId(merged.lightThemeId, themes);
  merged.darkThemeId = validThemeId(merged.darkThemeId, themes);
  for (const group of Object.keys(merged.extensionThemes)) {
    if (!themes.some((theme) => theme.meta.id === merged.extensionThemes[group])) {
      delete merged.extensionThemes[group];
    }
  }
  const fixFont = (prefs: Partial<ReadingPrefs> | undefined) =>
    prefs?.fontFamily && !(prefs.fontFamily in FONT_STACKS) ? { ...prefs, fontFamily: 'theme' as const } : prefs;
  for (const [themeId, prefs] of Object.entries(merged.prefsByTheme)) {
    merged.prefsByTheme[themeId] = fixFont(prefs) ?? {};
  }
  merged.globalPrefs = fixFont(merged.globalPrefs) ?? {};

  return merged;
}

export function normalizeRecent(raw: unknown): RecentEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: RecentEntry[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const candidate = entry as Partial<RecentEntry>;
    if (typeof candidate.path !== 'string' || typeof candidate.name !== 'string') continue;
    const path = displayPath(candidate.path);
    const id = path.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    result.push({ ...(candidate as RecentEntry), path });
  }
  return result.slice(0, 50);
}

function defaultOutlineOpen(kind: DocFile['kind']): boolean {
  return ['markdown', 'docx', 'pdf', 'html', 'epub', 'odt', 'notebook', 'pptx'].includes(kind);
}

function makePane(file: DocFile, themeId: string, history: HistoryRecord | null): Pane {
  return {
    id: uid(),
    file,
    themeId,
    editing: false,
    dirty: false,
    draft: null,
    lineEnding: null,
    outlineOpen: history?.outlineOpen ?? defaultOutlineOpen(file.kind),
    outlineTouched: typeof history?.outlineOpen === 'boolean',
    highlightsOpen: false,
    findOpen: false,
    findNonce: 0,
    findSeed: '',
    highlights: history?.highlights ?? [],
    outline: [],
    stats: history?.stats ?? {},
    scrollRatio: history?.scrollRatio ?? 0,
    zoom: history?.zoom ?? 1,
    zoomMode: history?.zoomMode ?? (history && history.zoom !== 1 ? 'custom' : 'fit-width'),
    pdfPage: history?.pdfPage ?? 1,
    reloadNonce: 0,
    loading: true,
    error: null,
    viewMode: history?.viewMode ?? null,
    wrapLines: false,
    encoding: history?.encoding ?? null,
    detectedEncoding: null,
    changedOnDisk: null,
  };
}

/** A new file is unsaved even before its first keystroke. */
function isUnsaved(pane: Pane): boolean {
  return pane.dirty || isNewFile(pane.file);
}

/** The folder the save dialog opens in: an open document, then the last recent file. */
function defaultSaveFolder(state: AppStore): string | null {
  const open = state.panes.find((pane) => !isNewFile(pane.file) && !pane.file.path.startsWith('web://'));
  if (open) return folderOf(open.file.path);
  const recent = state.recent.find((entry) => !entry.path.startsWith('web://'));
  return recent ? folderOf(recent.path) : null;
}

/** Live scroll position comes from the viewer, not from React state (P8). */
function liveScrollRatio(pane: Pane): number {
  const adapter = getDocAdapter(pane.id);
  try {
    return adapter ? adapter.getScrollRatio() : pane.scrollRatio;
  } catch {
    return pane.scrollRatio;
  }
}

function historyRecordFor(pane: Pane): HistoryRecord {
  const adapter = getDocAdapter(pane.id);
  return {
    key: pane.file.key,
    fileName: pane.file.name,
    path: pane.file.path,
    kind: pane.file.kind,
    size: pane.file.size,
    modified: pane.file.modified,
    lastOpened: Date.now(),
    scrollRatio: liveScrollRatio(pane),
    zoom: pane.zoom,
    zoomMode: pane.zoomMode,
    pdfPage: adapter?.getPdfPage?.() ?? pane.pdfPage,
    highlights: pane.highlights,
    stats: pane.stats,
    viewMode: pane.viewMode,
    ...(pane.outlineTouched ? { outlineOpen: pane.outlineOpen } : {}),
    ...(pane.file.fingerprint ? { fingerprint: pane.file.fingerprint } : {}),
    encoding: pane.encoding,
  };
}

function sortThemes(themes: ThemeDef[]): ThemeDef[] {
  return themes.sort((left, right) => {
    if (left.meta.order !== right.meta.order) return left.meta.order - right.meta.order;
    return left.meta.name.localeCompare(right.meta.name);
  });
}

const persistSettings = debounce((settings: Settings) => {
  void platform.storeSet(SETTINGS_KEY, settings).catch(() => undefined);
}, 250);

const persistRecent = debounce((recent: RecentEntry[]) => {
  void platform.storeSet(RECENT_KEY, recent).catch(() => undefined);
}, 300);

const persistSession = debounce((paths: string[]) => {
  void platform.storeSet(SESSION_KEY, paths).catch(() => undefined);
}, 400);

export const useAppStore = create<AppStore>((set, get) => {
  const writeHistory = (paneId: string) => {
    const pane = get().panes.find((item) => item.id === paneId);
    if (!pane) return Promise.resolve();
    return platform.historyPut(pane.file.key, historyRecordFor(pane)).catch(() => undefined);
  };

  const scheduleHistory = (paneId: string) => {
    const existing = historyTimers.get(paneId);
    if (existing) clearTimeout(existing);
    historyTimers.set(
      paneId,
      setTimeout(() => {
        historyTimers.delete(paneId);
        void writeHistory(paneId);
      }, 600),
    );
  };

  const flushHistory = (paneId: string) => {
    const timer = historyTimers.get(paneId);
    if (timer) {
      clearTimeout(timer);
      historyTimers.delete(paneId);
    }
    return writeHistory(paneId);
  };

  const rememberSession = () => {
    persistSession(
      get()
        .panes.filter((pane) => !pane.file.path.startsWith('web://') && !isNewFile(pane.file))
        .map((pane) => pane.file.path),
    );
  };

  const addRecent = async (file: DocFile) => {
    if (isNewFile(file)) return;
    const state = get();
    // Windows share one recent list; merge with what another window wrote
    // instead of replacing it with this window's stale copy.
    const stored = await platform.storeGet<RecentEntry[]>(RECENT_KEY).catch(() => null);
    const base = normalizeRecent(stored ?? state.recent);
    const previous = base.find((item) => item.path.toLowerCase() === file.path.toLowerCase());
    const entry: RecentEntry = {
      path: file.path,
      name: file.name,
      ext: file.ext,
      kind: file.kind,
      key: file.key,
      openedAt: Date.now(),
      size: file.size,
      modified: file.modified,
      ...(previous?.progress !== undefined ? { progress: previous.progress } : {}),
    };
    const next = [entry, ...base.filter((item) => item !== previous)].slice(0, state.settings.recentLimit);
    set({ recent: next });
    persistRecent(next);
    void platform.addRecentDocument(file.path);
  };

  const offerHistoryReconnect = async (pane: Pane) => {
    if (!pane.file.fingerprint || pane.highlights.length > 0) return;
    const record = await platform.historyFindByFingerprint(pane.file.fingerprint);
    if (!record || record.key === pane.file.key || !record.highlights?.length) return;
    get().toast(
      `This looks like ${record.fileName}, which you read before at another location.`,
      'info',
      {
        label: `Restore ${record.highlights.length} highlight${record.highlights.length === 1 ? '' : 's'}`,
        run: () => {
          get().updatePane(pane.id, { highlights: record.highlights });
          getDocAdapter(pane.id)?.applyHighlights(record.highlights);
        },
      },
    );
  };

  const saveSettings = (settings: Settings) => {
    set({ settings });
    persistSettings(settings);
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
    lastSession: [],
    toasts: [],
    storage: null,
    dialog: null,
    dialogTab: null,
    themeWarnings: [],
    lastHighlightColor: 'amber',
    systemDark: typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true,
    unsavedPrompt: null,

    async init() {
      if (get().ready) return;

      try {
        const builtin = loadBuiltinThemes();
        const warnings = [...builtin.warnings];
        const themes = [...builtin.themes];
        const customThemes: ThemeDef[] = [];

        try {
          for (const file of await platform.customThemesList()) {
            try {
              const parsed = parseThemeCss(file.css, false);
              if (themes.some((theme) => theme.meta.id === parsed.theme.meta.id)) {
                warnings.push(`${file.file_name}: theme id "${parsed.theme.meta.id}" collides with a built-in theme.`);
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
        sortThemes(themes);

        // One bad file must not stop start-up (O2).
        const read = async <T,>(key: string): Promise<T | null> => {
          try {
            return await platform.storeGet<T>(key);
          } catch {
            return null;
          }
        };
        const [storedSettings, storedRecent, storedSession, recovered] = await Promise.all([
          read<Settings>(SETTINGS_KEY),
          read<RecentEntry[]>(RECENT_KEY),
          platform.sessionPaths(),
          platform.storageRecoveryNotices(),
        ]);
        const settings = normalizeSettings(storedSettings, themes);
        const recent = normalizeRecent(storedRecent).slice(0, settings.recentLimit);
        const lastSession = Array.isArray(storedSession)
          ? storedSession.filter((path): path is string => typeof path === 'string').map(displayPath)
          : [];

        // Panes are intentionally never restored automatically. Every launch
        // starts with an empty reading room; "Reopen last session" is offered.
        set({
          ready: true,
          settings,
          themes,
          customThemes,
          recent,
          lastSession,
          panes: [],
          activeId: null,
          themeWarnings: warnings,
          initError: null,
        });

        for (const key of recovered) {
          get().toast(
            `Your ${key} file could not be read and was restored from a backup or reset. A copy was kept in the data folder.`,
            'error',
            { label: 'Open data folder', run: () => void platform.openDataFolder() },
          );
        }
        if (warnings.length > 0) {
          get().toast(`${warnings.length} theme warning(s). See Preferences > Themes.`, 'info');
        }
      } catch (error) {
        set({ ready: true, initError: (error as Error).message });
      }
    },

    async openFiles(files) {
      if (files.length === 0) return;
      const state = get();
      const existing = new Map(state.panes.map((pane) => [pane.file.path.toLowerCase(), pane.id]));
      const fresh = files.filter((file) => {
        const open = existing.get(file.path.toLowerCase());
        if (open) set({ activeId: open });
        return !open;
      });
      if (fresh.length === 0) return;

      const histories = await Promise.all(
        fresh.map((file) => platform.historyGet(file.key).catch(() => null)),
      );

      const created = fresh.map((file, index) => {
        const themeId = validThemeId(
          state.settings.extensionThemes[groupForKind(file.kind)] ?? selectDefaultTheme(get()).meta.id,
          state.themes,
        );
        return makePane(file, themeId, histories[index]);
      });

      set((current) => ({
        panes: [...current.panes, ...created],
        activeId: created[created.length - 1].id,
      }));

      for (const pane of created) {
        await addRecent(pane.file);
        scheduleHistory(pane.id);
        void offerHistoryReconnect(pane);
      }
      rememberSession();
      await platform.growWindowForPanes(get().panes.length);
    },

    async openPaths(paths) {
      if (paths.length === 0) return;
      await get().openPicked(await platform.statPaths(paths));
    },

    async openPicked(result) {
      get().reportFailures(result.failures);
      await get().openFiles(result.files);
    },

    async pickAndOpen() {
      try {
        await get().openPicked(await platform.pickDocuments());
      } catch (error) {
        get().toast((error as Error).message || String(error), 'error');
      }
    },

    reportFailures(failures) {
      if (failures.length === 0) return;
      const openable = failures.length === 1 && platform.IS_TAURI ? failures[0] : null;
      const action = openable
        ? {
            label: t('action.openWithDefault'),
            run: () =>
              void platform.openWithDefaultApp(openable.path).catch((error: unknown) =>
                get().toast(String((error as Error)?.message ?? error), 'error'),
              ),
          }
        : undefined;
      const message =
        failures.length === 1
          ? t('toast.openFailedOne', { name: failures[0].name, reason: failures[0].reason })
          : t('toast.openFailedMany', {
              count: failures.length,
              list: failures
                .slice(0, 4)
                .map((failure) => failure.name)
                .join(', ') + (failures.length > 4 ? '…' : ''),
            });
      get().toast(message, 'error', action);
    },

    async openRecent(entry) {
      if (!platform.IS_TAURI) {
        get().toast('Recent files reopen in the desktop app. Choose the file in the browser.', 'info');
        return;
      }
      const result = await platform.statPaths([entry.path]);
      if (result.files.length === 0) {
        get().toast(`Could not find ${entry.name}. It may have moved.`, 'error', {
          label: 'Remove from recent',
          run: () => void get().removeRecent(entry.path),
        });
        return;
      }
      await get().openFiles(result.files);
    },

    async removeRecent(path) {
      const stored = await platform.storeGet<RecentEntry[]>(RECENT_KEY).catch(() => null);
      const recent = normalizeRecent(stored ?? get().recent).filter((item) => item.path !== path);
      set({ recent });
      persistRecent(recent);
    },

    clearRecent() {
      set({ recent: [] });
      persistRecent([]);
    },

    async reopenLastSession() {
      await get().openPaths(get().lastSession);
    },

    async closePane(id) {
      const state = get();
      const index = state.panes.findIndex((pane) => pane.id === id);
      if (index < 0) return;
      const pane = state.panes[index];

      // An in-memory new file has no history record and no recent entry.
      if (!isNewFile(pane.file)) {
        const progress = liveScrollRatio(pane);
        const stored = await platform.storeGet<RecentEntry[]>(RECENT_KEY).catch(() => null);
        const recent = normalizeRecent(stored ?? state.recent).map((item) =>
          item.path.toLowerCase() === pane.file.path.toLowerCase() ? { ...item, progress } : item,
        );
        set({ recent });
        persistRecent(recent);
        await flushHistory(id);
      }

      const panes = get().panes.filter((item) => item.id !== id);
      let activeId = get().activeId;
      if (activeId === id) activeId = panes[Math.min(index, panes.length - 1)]?.id ?? null;
      set({ panes, activeId });
      rememberSession();
    },

    async requestClosePane(id) {
      const pane = get().panes.find((item) => item.id === id);
      if (!pane) return;
      if (isUnsaved(pane)) {
        set({ unsavedPrompt: { intent: 'close-pane', paneId: id }, dialog: null, dialogTab: null });
        return;
      }
      await get().closePane(id);
    },

    requestCloseApp() {
      const state = get();
      if (state.unsavedPrompt) return;
      if (!state.hasUnsavedChanges()) {
        void platform.destroyWindow();
        return;
      }
      set({ unsavedPrompt: { intent: 'close-app', paneId: null }, dialog: null, dialogTab: null });
    },

    requestQuitApp() {
      const state = get();
      if (state.unsavedPrompt) return;
      if (!state.hasUnsavedChanges()) {
        void platform.closeAllWindows();
        return;
      }
      set({ unsavedPrompt: { intent: 'quit-app', paneId: null }, dialog: null, dialogTab: null });
    },

    async resolveUnsavedPrompt(action) {
      const prompt = get().unsavedPrompt;
      if (!prompt) return;

      if (action === 'cancel') {
        set({ unsavedPrompt: null });
        return;
      }

      if (prompt.intent === 'leave-edit') {
        const pane = get().panes.find((item) => item.id === prompt.paneId);
        if (!pane) {
          set({ unsavedPrompt: null });
          return;
        }
        if (action === 'save') {
          const saved = await get().savePane(pane.id);
          if (!saved) return;
        }
        const current = get().panes.find((item) => item.id === pane.id);
        if (!current) {
          set({ unsavedPrompt: null });
          return;
        }
        set({ unsavedPrompt: null });
        const discardNew = action === 'discard' && isNewFile(current.file);
        get().updatePane(pane.id, {
          editing: false,
          dirty: false,
          draft: action === 'save' ? current.draft : discardNew ? '' : null,
          lineEnding: action === 'save' || discardNew ? current.lineEnding : null,
          loading: true,
          error: null,
          reloadNonce: current.reloadNonce + 1,
        });
        return;
      }

      if (prompt.intent === 'close-pane') {
        const pane = get().panes.find((item) => item.id === prompt.paneId);
        if (!pane) {
          set({ unsavedPrompt: null });
          return;
        }
        if (action === 'save') {
          const saved = await get().savePane(pane.id);
          if (!saved) return;
        }
        set({ unsavedPrompt: null });
        await get().closePane(pane.id);
        return;
      }

      if (prompt.intent === 'close-app' || prompt.intent === 'quit-app') {
        if (action === 'save') {
          const unsaved = get().panes.filter(isUnsaved);
          for (const pane of unsaved) {
            const saved = await get().savePane(pane.id);
            if (!saved) return;
          }
        }
        if (action === 'discard') {
          // Quit closes windows through their close-requested handler, so the
          // discarded panes must stop looking dirty before that handler runs.
          set({ panes: get().panes.map((pane) => ({ ...pane, dirty: false })) });
        }
        set({ unsavedPrompt: null });
        if (prompt.intent === 'quit-app') void platform.closeAllWindows();
        else void platform.destroyWindow();
      }
    },

    hasUnsavedChanges() {
      return get().panes.some(isUnsaved);
    },

    newTextFile() {
      const state = get();
      const file = makeNewTextFile();
      const themeId = validThemeId(
        state.settings.extensionThemes[groupForKind(file.kind)] ?? selectDefaultTheme(state).meta.id,
        state.themes,
      );
      const pane: Pane = {
        id: uid(),
        file,
        themeId,
        editing: true,
        dirty: true,
        draft: '',
        lineEnding: '\r\n',
        outlineOpen: false,
        outlineTouched: false,
        highlightsOpen: false,
        findOpen: false,
        findNonce: 0,
        findSeed: '',
        highlights: [],
        outline: [],
        stats: { words: 0, minutes: 1 },
        scrollRatio: 0,
        zoom: 1,
        zoomMode: 'fit-width',
        pdfPage: 1,
        reloadNonce: 0,
        loading: false,
        error: null,
        viewMode: null,
        wrapLines: false,
        encoding: 'utf-8',
        detectedEncoding: 'utf-8',
        changedOnDisk: null,
      };
      set({ panes: [...state.panes, pane], activeId: pane.id, dialog: null, dialogTab: null });
      void platform.growWindowForPanes(get().panes.length);
    },

    toggleEdit(id) {
      const state = get();
      const pane = state.panes.find((item) => item.id === id);
      if (!pane || !isEditableFile(pane.file)) return;

      if (pane.editing) {
        if (isUnsaved(pane)) {
          set({ unsavedPrompt: { intent: 'leave-edit', paneId: id }, dialog: null, dialogTab: null });
          return;
        }
        get().updatePane(id, {
          editing: false,
          dirty: false,
          draft: pane.draft,
          lineEnding: pane.lineEnding,
          loading: true,
          error: null,
          reloadNonce: pane.reloadNonce + 1,
        });
        return;
      }

      get().updatePane(id, {
        editing: true,
        dirty: isNewFile(pane.file),
        loading: true,
        error: null,
      });
    },

    setDraft(id, draft, dirty) {
      const pane = get().panes.find((item) => item.id === id);
      if (!pane) return;
      if (pane.draft === draft && pane.dirty === dirty) return;
      set({ panes: get().panes.map((item) => (item.id === id ? { ...item, draft, dirty } : item)) });
    },

    async savePane(id) {
      const state = get();
      const pane = state.panes.find((item) => item.id === id);
      if (!pane || !isEditableFile(pane.file)) return false;
      if (!isUnsaved(pane)) return true;
      if (savingPanes.has(id)) return false;

      const text = pane.draft ?? '';
      const lineEnding = (pane.lineEnding ?? '\r\n') as LineEnding;
      const contents = applyLineEnding(text, lineEnding);
      const encoding = pane.encoding ?? pane.detectedEncoding ?? 'utf-8';

      savingPanes.add(id);
      try {
        const file = isNewFile(pane.file)
          ? await platform.saveNewTextDocument(pane.file.name, defaultSaveFolder(get()), contents, encoding)
          : await platform.saveDocumentText(pane.file, contents, encoding);
        if (!file) return false;

        const current = get().panes.find((item) => item.id === id);
        if (!current) return false;

        get().updatePane(id, {
          file,
          draft: text,
          dirty: false,
          lineEnding,
          encoding,
          detectedEncoding: encoding,
          changedOnDisk: null,
          error: null,
          loading: false,
        });
        await addRecent(file);
        scheduleHistory(id);
        rememberSession();
        get().toast(`Saved ${file.name}.`, 'success');
        return true;
      } catch (error) {
        get().toast((error as Error).message || String(error), 'error');
        return false;
      } finally {
        savingPanes.delete(id);
      }
    },

    setActive(id) {
      if (get().activeId === id) return;
      set({ activeId: id });
    },

    setPaneTheme(id, themeId) {
      const state = get();
      const theme = findTheme(state.themes, themeId);
      const pane = state.panes.find((item) => item.id === id);
      if (!pane) return;

      set({ panes: state.panes.map((item) => (item.id === id ? { ...item, themeId: theme.meta.id } : item)) });

      if (state.settings.rememberThemePerType) {
        saveSettings({
          ...state.settings,
          extensionThemes: { ...state.settings.extensionThemes, [groupForKind(pane.file.kind)]: theme.meta.id },
        });
      }
    },

    updatePane(id, patch) {
      const state = get();
      if (!state.panes.some((item) => item.id === id)) return;
      set({ panes: state.panes.map((item) => (item.id === id ? { ...item, ...patch } : item)) });

      if (
        'zoom' in patch ||
        'zoomMode' in patch ||
        'pdfPage' in patch ||
        'stats' in patch ||
        'highlights' in patch ||
        'viewMode' in patch ||
        'outlineOpen' in patch ||
        'encoding' in patch
      ) {
        scheduleHistory(id);
      }
    },

    reloadPane(id) {
      const pane = get().panes.find((item) => item.id === id);
      if (!pane) return;
      if (pane.editing && isUnsaved(pane)) {
        get().toast('Save or discard your changes before reloading the document.', 'info');
        return;
      }
      const scrollRatio = liveScrollRatio(pane);
      const apply = (file: DocFile) => {
        const current = get().panes.find((item) => item.id === id);
        if (!current) return;
        get().updatePane(id, {
          file,
          scrollRatio,
          loading: true,
          error: null,
          changedOnDisk: null,
          editing: false,
          dirty: false,
          draft: null,
          lineEnding: null,
          reloadNonce: current.reloadNonce + 1,
        });
      };
      if (!platform.IS_TAURI || pane.file.webFile) {
        apply(pane.file);
        return;
      }
      // Refresh size and date so the change detector settles (U14).
      void platform.statFile(pane.file.path).then(
        (meta) => apply({ ...pane.file, size: meta.size, modified: meta.modified }),
        () => apply(pane.file),
      );
    },

    touchHistory(id) {
      scheduleHistory(id);
    },

    setHighlights(id, highlights) {
      get().updatePane(id, { highlights });
    },

    addHighlight(id, highlight) {
      const pane = get().panes.find((item) => item.id === id);
      if (!pane) return;
      set({ lastHighlightColor: highlight.color });
      get().updatePane(id, { highlights: [...pane.highlights, highlight] });
    },

    updateHighlight(id, highlightId, patch) {
      const pane = get().panes.find((item) => item.id === id);
      if (!pane) return;
      if (patch.color) set({ lastHighlightColor: patch.color });
      get().updatePane(id, {
        highlights: pane.highlights.map((item) => (item.id === highlightId ? { ...item, ...patch } : item)),
      });
    },

    removeHighlight(id, highlightId) {
      const pane = get().panes.find((item) => item.id === id);
      if (!pane) return;
      get().updatePane(id, { highlights: pane.highlights.filter((item) => item.id !== highlightId) });
    },

    setOutline(id, outline) {
      const pane = get().panes.find((item) => item.id === id);
      if (!pane) return;
      // Respect a choice the reader made; otherwise open for long outlines.
      const outlineOpen = pane.outlineTouched
        ? pane.outlineOpen
        : outline.length > 2 && defaultOutlineOpen(pane.file.kind);
      set({
        panes: get().panes.map((item) => (item.id === id ? { ...item, outline, outlineOpen } : item)),
      });
    },

    setStats(id, stats) {
      get().updatePane(id, { stats });
    },

    setSettings(patch) {
      const state = get();
      saveSettings({
        ...state.settings,
        ...patch,
        extensionThemes: patch.extensionThemes ?? state.settings.extensionThemes,
        prefsByTheme: patch.prefsByTheme ?? state.settings.prefsByTheme,
        globalPrefs: patch.globalPrefs ?? state.settings.globalPrefs,
      });
    },

    setPrefs(themeId, patch) {
      const state = get();
      saveSettings({
        ...state.settings,
        prefsByTheme: {
          ...state.settings.prefsByTheme,
          [themeId]: { ...(state.settings.prefsByTheme[themeId] ?? {}), ...patch },
        },
      });
    },

    setGlobalPrefs(patch) {
      const state = get();
      saveSettings({ ...state.settings, globalPrefs: { ...state.settings.globalPrefs, ...patch } });
    },

    applyPrefsToAllThemes(themeId) {
      const state = get();
      const theme = findTheme(state.themes, themeId);
      const current = effectivePrefs(theme, state.settings.prefsByTheme[themeId], state.settings.globalPrefs);
      // The chosen theme's values become the shared layer; per-theme overrides go.
      saveSettings({ ...state.settings, globalPrefs: current, prefsByTheme: {} });
      get().toast(`Reading settings from ${theme.meta.name} now apply to every theme.`, 'success');
    },

    resetPrefs(themeId) {
      const state = get();
      const prefsByTheme = { ...state.settings.prefsByTheme };
      delete prefsByTheme[themeId];
      saveSettings({ ...state.settings, prefsByTheme });
    },

    setExtensionTheme(group, themeId) {
      const state = get();
      const extensionThemes = { ...state.settings.extensionThemes };
      if (themeId) extensionThemes[group] = validThemeId(themeId, state.themes);
      else delete extensionThemes[group];
      saveSettings({ ...state.settings, extensionThemes });
    },

    applySuggestedPairings() {
      const state = get();
      const extensionThemes: Record<string, string> = {};
      for (const [group, themeId] of Object.entries(SUGGESTED_THEME_PAIRINGS)) {
        if (state.themes.some((theme) => theme.meta.id === themeId)) extensionThemes[group] = themeId;
      }
      saveSettings({ ...state.settings, extensionThemes });
      get().toast('Suggested theme pairings applied.', 'success');
    },

    setDefaultTheme(themeId) {
      const state = get();
      const id = validThemeId(themeId, state.themes);
      if (state.settings.appearanceMode === 'system') {
        const appearance = findTheme(state.themes, id).meta.appearance;
        saveSettings({
          ...state.settings,
          ...(appearance === 'dark' ? { darkThemeId: id } : { lightThemeId: id }),
        });
        return;
      }
      saveSettings({ ...state.settings, defaultThemeId: id });
    },

    setSystemDark(dark) {
      if (get().systemDark !== dark) set({ systemDark: dark });
    },

    async importTheme(css) {
      const state = get();
      const canonical = sanitizeThemeCss(css);
      const theme = parseThemeCss(canonical, false).theme;

      if (state.themes.some((item) => item.meta.builtin && item.meta.id === theme.meta.id)) {
        throw new Error('That theme id belongs to a built-in theme. Choose a different id.');
      }

      await platform.saveCustomTheme(theme.meta.id, canonical);
      set({
        customThemes: [...state.customThemes.filter((item) => item.meta.id !== theme.meta.id), theme],
        themes: sortThemes([...state.themes.filter((item) => item.meta.id !== theme.meta.id), theme]),
      });
      get().toast(`Imported ${theme.meta.name}.`, 'success');
      void get().refreshStorage();
    },

    async deleteTheme(themeId) {
      const state = get();
      const theme = state.themes.find((item) => item.meta.id === themeId);
      if (!theme) return;
      if (theme.meta.builtin) throw new Error('Built-in themes cannot be deleted.');

      await platform.deleteCustomTheme(themeId);
      const extensionThemes = { ...state.settings.extensionThemes };
      for (const group of Object.keys(extensionThemes)) {
        if (extensionThemes[group] === themeId) delete extensionThemes[group];
      }
      const fallback = (id: string) => (id === themeId ? 'warm-ink' : id);
      const settings = {
        ...state.settings,
        extensionThemes,
        defaultThemeId: fallback(state.settings.defaultThemeId),
        lightThemeId: themeId === state.settings.lightThemeId ? 'paper-white' : state.settings.lightThemeId,
        darkThemeId: fallback(state.settings.darkThemeId),
      };

      set({
        themes: state.themes.filter((item) => item.meta.id !== themeId),
        customThemes: state.customThemes.filter((item) => item.meta.id !== themeId),
        panes: state.panes.map((pane) =>
          pane.themeId === themeId ? { ...pane, themeId: settings.defaultThemeId } : pane,
        ),
      });
      saveSettings(settings);
      get().toast(`Deleted ${theme.meta.name}.`, 'success');
      void get().refreshStorage();
    },

    async clearHistory() {
      const count = await platform.historyClear();
      set({ panes: get().panes.map((pane) => ({ ...pane, highlights: [] })) });
      get().toast(`Cleared ${count} reading history record(s).`, 'success');
      void get().refreshStorage();
    },

    async exportSnapshot(format) {
      try {
        const state = get();
        const history = await platform.historyExportAll();
        const snapshot: Snapshot = {
          format: 'docviewer-snapshot',
          version: 1,
          exportedAt: new Date().toISOString(),
          appVersion: APP_VERSION,
          settings: state.settings,
          history,
          recent: state.recent,
          themes: state.customThemes.map((theme) => ({ id: theme.meta.id, name: theme.meta.name, css: theme.rawCss })),
        };

        const date = new Date().toISOString().slice(0, 10);
        const json = JSON.stringify(snapshot, null, 2);
        const path =
          format === 'json'
            ? await platform.exportText('snapshot', `snapshot-export-${date}.docv.json`, json)
            : await platform.exportSnapshotBundle(
                `snapshot-export-${date}.zip`,
                json,
                snapshot.themes.map((theme) => ({ file_name: `${theme.id}.css`, css: theme.css })),
              );
        if (path) get().toast(format === 'json' ? 'Snapshot exported.' : 'Snapshot bundle exported.', 'success');
      } catch (error) {
        get().toast((error as Error).message || String(error), 'error');
      }
    },

    async importSnapshot() {
      const imported = await platform.importText('snapshot');
      if (!imported) return;

      let snapshot: Snapshot;
      try {
        snapshot = JSON.parse(imported.contents) as Snapshot;
      } catch (error) {
        throw new Error(`That snapshot is not valid JSON: ${(error as Error).message}`, { cause: error });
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
          if (state.themes.some((item) => item.meta.builtin && item.meta.id === parsed.theme.meta.id)) continue;
          await platform.saveCustomTheme(parsed.theme.meta.id, canonical);
          importedThemes += 1;
        } catch {
          // Skip invalid themes rather than aborting a good snapshot.
        }
      }

      const importedHistory = await platform.historyImport(snapshot.history ?? []);
      const customThemes: ThemeDef[] = [];
      const themes = state.themes.filter((theme) => theme.meta.builtin);
      for (const file of await platform.customThemesList()) {
        try {
          const parsed = parseThemeCss(file.css, false);
          if (themes.some((theme) => theme.meta.id === parsed.theme.meta.id)) continue;
          themes.push(parsed.theme);
          customThemes.push(parsed.theme);
        } catch {
          // Ignore broken custom theme files.
        }
      }
      sortThemes(themes);

      const settings = normalizeSettings(snapshot.settings, themes);
      const recent = normalizeRecent(snapshot.recent).slice(0, settings.recentLimit);
      set({ settings, recent, themes, customThemes });
      persistSettings(settings);
      persistRecent(recent);
      void get().refreshStorage();
      get().toast(`Snapshot imported: ${importedHistory} history record(s), ${importedThemes} theme(s).`, 'success');
    },

    async refreshStorage() {
      try {
        set({ storage: await platform.storageInfo() });
      } catch {
        set({ storage: null });
      }
    },

    toast(message, tone = 'info', action) {
      const id = uid();
      set((state) => ({ toasts: [...state.toasts, { id, message, tone, ...(action ? { action } : {}) }] }));
      const timer = setTimeout(() => {
        toastTimers.delete(id);
        set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
      }, action ? 10000 : tone === 'error' ? 8000 : 4500);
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

export type AppState = ReturnType<typeof useAppStore.getState>;

export function selectActivePane(state: AppState): Pane | null {
  return state.panes.find((pane) => pane.id === state.activeId) ?? null;
}

export function selectThemeForPane(state: AppState, pane: Pane): ThemeDef {
  return findTheme(state.themes, pane.themeId);
}

/** The default theme, following Windows light/dark when the user asked for it. */
export function selectDefaultTheme(state: AppState): ThemeDef {
  const { settings } = state;
  if (settings.appearanceMode === 'system') {
    return findTheme(state.themes, state.systemDark ? settings.darkThemeId : settings.lightThemeId);
  }
  return findTheme(state.themes, settings.defaultThemeId);
}

/** Theme for the window chrome: the default theme unless the user chose otherwise (D5). */
export function selectShellTheme(state: AppState): ThemeDef {
  if (state.settings.shellTheme === 'active-document') {
    const pane = selectActivePane(state);
    if (pane) return selectThemeForPane(state, pane);
  }
  return selectDefaultTheme(state);
}
