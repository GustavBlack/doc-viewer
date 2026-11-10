import type { MessageKey } from '../i18n';

/**
 * Every keyboard shortcut, in one table. The key handler, the menu labels and
 * the shortcut sheet all read from here, so they cannot drift apart (U2).
 */
export type ShortcutId =
  | 'open'
  | 'close'
  | 'nextPane'
  | 'prevPane'
  | 'pane'
  | 'find'
  | 'findNext'
  | 'findPrev'
  | 'goTo'
  | 'escape'
  | 'outline'
  | 'highlights'
  | 'highlightSelection'
  | 'larger'
  | 'smaller'
  | 'reset'
  | 'nextTheme'
  | 'viewSource'
  | 'back'
  | 'forward'
  | 'print'
  | 'preferences'
  | 'help'
  | 'fullscreen'
  | 'quit';

export interface Shortcut {
  id: ShortcutId;
  /** Display form, e.g. 'Ctrl+Shift+T'. */
  keys: string;
  /** Other inputs that trigger the same action, shown in the shortcut sheet. */
  also?: string[];
  section: 'Documents' | 'Reading' | 'Window';
  description: MessageKey;
  /** Handled by the operating system, not by App.tsx. */
  passive?: boolean;
}

export const SHORTCUTS: Shortcut[] = [
  { id: 'open', keys: 'Ctrl+O', section: 'Documents', description: 'shortcut.open' },
  { id: 'close', keys: 'Ctrl+W', section: 'Documents', description: 'shortcut.close' },
  { id: 'nextPane', keys: 'Ctrl+Tab', section: 'Documents', description: 'shortcut.nextPane' },
  { id: 'prevPane', keys: 'Ctrl+Shift+Tab', section: 'Documents', description: 'shortcut.prevPane' },
  { id: 'pane', keys: 'Ctrl+1…8', section: 'Documents', description: 'shortcut.pane' },
  { id: 'find', keys: 'Ctrl+F', section: 'Documents', description: 'shortcut.find' },
  { id: 'findNext', keys: 'F3', also: ['Enter'], section: 'Documents', description: 'shortcut.findNext' },
  { id: 'findPrev', keys: 'Shift+F3', also: ['Shift+Enter'], section: 'Documents', description: 'shortcut.findPrev' },
  { id: 'goTo', keys: 'Ctrl+G', section: 'Documents', description: 'shortcut.goTo' },
  { id: 'escape', keys: 'Esc', section: 'Documents', description: 'shortcut.escape' },
  { id: 'outline', keys: 'Ctrl+B', section: 'Reading', description: 'shortcut.outline' },
  { id: 'highlights', keys: 'Ctrl+H', section: 'Reading', description: 'shortcut.highlights' },
  { id: 'highlightSelection', keys: 'Ctrl+Shift+H', section: 'Reading', description: 'shortcut.highlightSelection' },
  { id: 'larger', keys: 'Ctrl+=', also: ['Ctrl+Wheel'], section: 'Reading', description: 'shortcut.larger' },
  { id: 'smaller', keys: 'Ctrl+-', also: ['Ctrl+Wheel'], section: 'Reading', description: 'shortcut.smaller' },
  { id: 'reset', keys: 'Ctrl+0', section: 'Reading', description: 'shortcut.reset' },
  { id: 'nextTheme', keys: 'Ctrl+Shift+T', section: 'Reading', description: 'shortcut.nextTheme' },
  { id: 'viewSource', keys: 'Ctrl+U', section: 'Reading', description: 'shortcut.viewSource' },
  { id: 'back', keys: 'Alt+Left', section: 'Reading', description: 'shortcut.back' },
  { id: 'forward', keys: 'Alt+Right', section: 'Reading', description: 'shortcut.forward' },
  { id: 'print', keys: 'Ctrl+P', section: 'Window', description: 'shortcut.print' },
  { id: 'preferences', keys: 'Ctrl+,', section: 'Window', description: 'shortcut.preferences' },
  { id: 'help', keys: 'F1', section: 'Window', description: 'shortcut.help' },
  { id: 'fullscreen', keys: 'F11', section: 'Window', description: 'shortcut.fullscreen' },
  { id: 'quit', keys: 'Alt+F4', section: 'Window', description: 'shortcut.quit', passive: true },
];

const KEY_NAMES: Record<string, string> = {
  esc: 'escape',
  left: 'arrowleft',
  right: 'arrowright',
};

/** True when the keyboard event matches a display form such as 'Ctrl+Shift+T'. */
export function matchesShortcut(event: KeyboardEvent, keys: string): boolean {
  const parts = keys.split('+');
  const rawKey = parts[parts.length - 1].toLowerCase();
  const key = KEY_NAMES[rawKey] ?? rawKey;
  const wantCtrl = parts.includes('Ctrl');
  const wantShift = parts.includes('Shift');
  const wantAlt = parts.includes('Alt');
  const pressed = event.key.toLowerCase();
  const zoomKey = key === '=' || key === '-';
  const sameKey =
    pressed === key || (key === '=' && pressed === '+') || (key === '-' && pressed === '_');

  return (
    sameKey &&
    (event.ctrlKey || event.metaKey) === wantCtrl &&
    event.altKey === wantAlt &&
    (wantShift ? event.shiftKey : !event.shiftKey || zoomKey)
  );
}

export function shortcutFor(id: ShortcutId): Shortcut {
  return SHORTCUTS.find((item) => item.id === id) ?? SHORTCUTS[0];
}

/** Pane number for Ctrl+1 … Ctrl+8, or null. */
export function paneNumberFor(event: KeyboardEvent): number | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return null;
  const digit = Number(event.key);
  return Number.isInteger(digit) && digit >= 1 && digit <= 8 ? digit : null;
}
