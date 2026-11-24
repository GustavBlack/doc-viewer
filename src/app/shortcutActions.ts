import { sendPaneCommand } from '../lib/paneCommands';
import * as platform from '../lib/platform';
import { matchesShortcut, paneNumberFor, SHORTCUTS, type ShortcutId } from '../lib/shortcuts';
import { isEditableTarget } from '../lib/utils';
import { selectActivePane, useAppStore } from '../store/appStore';
import {
  adjustSize,
  focusPane,
  navigateHistory,
  nextTheme,
  openFind,
  printPane,
  toggleOutline,
  toggleSourceView,
} from './actions';

type Action = (event: KeyboardEvent) => void;

function withPane(run: (paneId: string) => void): Action {
  return () => {
    const pane = selectActivePane(useAppStore.getState());
    if (pane) run(pane.id);
  };
}

function cyclePane(direction: 1 | -1): Action {
  return () => {
    const state = useAppStore.getState();
    if (state.panes.length < 2) return;
    const index = Math.max(0, state.panes.findIndex((pane) => pane.id === state.activeId));
    const next = state.panes[(index + direction + state.panes.length) % state.panes.length];
    focusPane(next.id);
  };
}

/** F3 opens the find bar when it is closed, otherwise steps through matches. */
function findStep(paneId: string, command: 'find-next' | 'find-prev'): void {
  const pane = useAppStore.getState().panes.find((item) => item.id === paneId);
  if (!pane?.findOpen) openFind(paneId);
  else sendPaneCommand(paneId, command);
}

const ACTIONS: Partial<Record<ShortcutId, Action>> = {
  open: () => void useAppStore.getState().pickAndOpen(),
  close: withPane((id) => void useAppStore.getState().requestClosePane(id)),
  nextPane: cyclePane(1),
  prevPane: cyclePane(-1),
  pane: () => {
    // Handled through paneNumberFor before the table is consulted.
  },
  find: withPane(openFind),
  findNext: withPane((id) => findStep(id, 'find-next')),
  findPrev: withPane((id) => findStep(id, 'find-prev')),
  goTo: withPane((id) => sendPaneCommand(id, 'go-to')),
  escape: () => {
    // Handled first in handleGlobalKey.
  },
  outline: withPane(toggleOutline),
  highlights: withPane((id) => {
    const pane = useAppStore.getState().panes.find((item) => item.id === id);
    if (pane) useAppStore.getState().updatePane(id, { highlightsOpen: !pane.highlightsOpen });
  }),
  highlightSelection: withPane((id) => sendPaneCommand(id, 'highlight-selection')),
  larger: withPane((id) => adjustSize(id, 1)),
  smaller: withPane((id) => adjustSize(id, -1)),
  reset: withPane((id) => adjustSize(id, 0)),
  nextTheme: () => nextTheme(),
  viewSource: withPane(toggleSourceView),
  back: withPane((id) => navigateHistory(id, -1)),
  forward: withPane((id) => navigateHistory(id, 1)),
  print: withPane(printPane),
  preferences: () => useAppStore.getState().openDialog('preferences'),
  help: () => useAppStore.getState().openDialog('shortcuts'),
  fullscreen: () => void platform.toggleFullscreen(),
};

export const SHORTCUT_ACTION_IDS = Object.keys(ACTIONS) as ShortcutId[];

/** Shortcuts that still work while typing in the find field. */
const WHILE_EDITING = new Set<ShortcutId>(['findNext', 'findPrev', 'find', 'help', 'preferences', 'open']);

export function handleGlobalKey(event: KeyboardEvent): void {
  if (event.defaultPrevented) return;
  const state = useAppStore.getState();
  const pane = selectActivePane(state);

  if (event.key === 'Escape') {
    if (state.unsavedPrompt) {
      void state.resolveUnsavedPrompt('cancel');
      return;
    }
    if (state.dialog) {
      state.closeDialog();
      return;
    }
    if (pane?.editing) {
      state.toggleEdit(pane.id);
      return;
    }
    if (pane?.findOpen) {
      state.updatePane(pane.id, { findOpen: false });
      return;
    }
    if (pane?.highlightsOpen) state.updatePane(pane.id, { highlightsOpen: false });
    return;
  }

  // The editor owns its keys (Ctrl+S); only app-level shortcuts stay live.
  if (pane?.editing) {
    const number = paneNumberFor(event);
    if (number !== null) {
      const target = state.panes[number - 1];
      if (target) {
        event.preventDefault();
        focusPane(target.id);
      }
      return;
    }
    for (const shortcut of SHORTCUTS) {
      if (shortcut.passive || !matchesShortcut(event, shortcut.keys)) continue;
      if (!['close', 'open', 'help', 'preferences', 'fullscreen', 'nextPane', 'prevPane'].includes(shortcut.id)) return;
      const action = ACTIONS[shortcut.id];
      if (!action) return;
      event.preventDefault();
      action(event);
      return;
    }
    return;
  }

  const editable = isEditableTarget(event.target);

  const number = paneNumberFor(event);
  if (number !== null && !editable) {
    const target = state.panes[number - 1];
    if (target) {
      event.preventDefault();
      focusPane(target.id);
    }
    return;
  }

  for (const shortcut of SHORTCUTS) {
    if (shortcut.passive || !matchesShortcut(event, shortcut.keys)) continue;
    if (editable && !WHILE_EDITING.has(shortcut.id)) return;
    const action = ACTIONS[shortcut.id];
    if (!action) return;
    event.preventDefault();
    action(event);
    return;
  }
}
