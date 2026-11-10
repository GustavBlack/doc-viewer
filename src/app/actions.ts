import { DEFAULT_READING_PREFS } from '../lib/defaults';
import { getDocAdapter } from '../lib/docRegistry';
import { sendPaneCommand } from '../lib/paneCommands';
import { effectivePrefs } from '../lib/prefs';
import { navigateScrollHistory } from '../lib/scroll';
import type { Pane } from '../lib/types';
import { clamp } from '../lib/utils';
import { activeViewMode, viewModesFor } from '../lib/viewModes';
import { selectActivePane, selectThemeForPane, useAppStore } from '../store/appStore';

/** Kinds whose size control is a zoom of the view rather than the text size. */
export function usesViewZoom(pane: Pane): boolean {
  if (pane.file.kind === 'pdf' || pane.file.kind === 'image' || pane.file.kind === 'spreadsheet') return true;
  return pane.file.ext === 'svg' && activeViewMode(pane.file, pane.viewMode) === 'image';
}

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 5;

/** direction 1 larger, -1 smaller, 0 reset. factor overrides the step. */
export function adjustSize(paneId: string, direction: 1 | -1 | 0, factor?: number): void {
  const state = useAppStore.getState();
  const pane = state.panes.find((item) => item.id === paneId);
  if (!pane) return;

  if (usesViewZoom(pane)) {
    if (direction === 0) {
      state.updatePane(pane.id, {
        zoom: 1,
        zoomMode: pane.file.kind === 'pdf' ? 'fit-width' : 'custom',
      });
      return;
    }
    const step = factor ?? (direction > 0 ? 1.1 : 1 / 1.1);
    state.updatePane(pane.id, {
      zoom: clamp(pane.zoom * step, ZOOM_MIN, ZOOM_MAX),
      zoomMode: 'custom',
    });
    return;
  }

  const theme = selectThemeForPane(state, pane);
  if (direction === 0) {
    state.setPrefs(theme.meta.id, { fontScale: DEFAULT_READING_PREFS.fontScale });
    return;
  }
  const prefs = effectivePrefs(theme, state.settings.prefsByTheme[theme.meta.id], state.settings.globalPrefs);
  const delta = factor ? (factor > 1 ? 0.05 : -0.05) : direction * 0.05;
  state.setPrefs(theme.meta.id, { fontScale: clamp(prefs.fontScale + delta, 0.8, 1.8) });
}

export function toggleOutline(paneId: string): void {
  const state = useAppStore.getState();
  const pane = state.panes.find((item) => item.id === paneId);
  if (!pane || pane.outline.length === 0) return;
  state.updatePane(paneId, { outlineOpen: !pane.outlineOpen, outlineTouched: true });
}

export function openFind(paneId: string): void {
  const state = useAppStore.getState();
  const pane = state.panes.find((item) => item.id === paneId);
  if (!pane) return;
  const selection = window.getSelection()?.toString().trim() ?? '';
  const seed = selection && !selection.includes('\n') && selection.length < 200 ? selection : '';
  state.updatePane(paneId, {
    findOpen: true,
    findNonce: pane.findNonce + 1,
    ...(seed ? { findSeed: seed } : {}),
  });
}

export function nextTheme(): void {
  const state = useAppStore.getState();
  if (state.themes.length === 0) return;
  const pane = selectActivePane(state);
  const currentId = pane?.themeId ?? state.settings.defaultThemeId;
  const index = state.themes.findIndex((theme) => theme.meta.id === currentId);
  const next = state.themes[(index + 1) % state.themes.length];
  if (pane) state.setPaneTheme(pane.id, next.meta.id);
  else state.setDefaultTheme(next.meta.id);
}

export function toggleSourceView(paneId: string): void {
  const state = useAppStore.getState();
  const pane = state.panes.find((item) => item.id === paneId);
  if (!pane) return;
  const modes = viewModesFor(pane.file);
  const source = modes.find((item) => item.id === 'source' || item.id === 'text');
  if (!source) return;
  const current = activeViewMode(pane.file, pane.viewMode);
  setViewMode(paneId, current === source.id ? modes[0].id : source.id);
}

export function setViewMode(paneId: string, mode: string): void {
  const state = useAppStore.getState();
  const pane = state.panes.find((item) => item.id === paneId);
  if (!pane || activeViewMode(pane.file, pane.viewMode) === mode) return;
  state.updatePane(paneId, {
    viewMode: mode,
    loading: true,
    error: null,
    outline: [],
    scrollRatio: 0,
  });
}

export function navigateHistory(paneId: string, direction: -1 | 1): void {
  const element = getDocAdapter(paneId)?.getScrollElement();
  if (element) navigateScrollHistory(element, direction);
}

const PRINTABLE = new Set(['markdown', 'html', 'docx', 'text', 'code', 'notebook', 'odt', 'rtf', 'pptx', 'epub']);

export function printPane(paneId: string): void {
  const state = useAppStore.getState();
  const pane = state.panes.find((item) => item.id === paneId);
  if (!pane) return;
  if (!PRINTABLE.has(pane.file.kind)) {
    state.toast('Printing works for text documents. Open this file with its default app to print it.', 'info');
    return;
  }
  if (pane.id !== state.activeId) state.setActive(pane.id);
  window.setTimeout(() => window.print(), 50);
}

export function focusPane(paneId: string): void {
  useAppStore.getState().setActive(paneId);
  sendPaneCommand(paneId, 'focus');
}
