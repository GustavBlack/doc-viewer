import { describe, expect, it } from 'vitest';

import { SHORTCUT_ACTION_IDS } from '../app/shortcutActions';
import { matchesShortcut, paneNumberFor, SHORTCUTS } from './shortcuts';

function key(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent('keydown', init);
}

describe('matchesShortcut', () => {
  it('matches modifiers exactly', () => {
    expect(matchesShortcut(key({ key: 'o', ctrlKey: true }), 'Ctrl+O')).toBe(true);
    expect(matchesShortcut(key({ key: 'o', ctrlKey: true, shiftKey: true }), 'Ctrl+O')).toBe(false);
    expect(matchesShortcut(key({ key: 'T', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+T')).toBe(true);
    expect(matchesShortcut(key({ key: 'F1' }), 'F1')).toBe(true);
    expect(matchesShortcut(key({ key: 'F3', shiftKey: true }), 'Shift+F3')).toBe(true);
    expect(matchesShortcut(key({ key: 'F3', shiftKey: true }), 'F3')).toBe(false);
    expect(matchesShortcut(key({ key: 'ArrowLeft', altKey: true }), 'Alt+Left')).toBe(true);
  });

  it('accepts + and = for zoom in', () => {
    expect(matchesShortcut(key({ key: '+', ctrlKey: true, shiftKey: true }), 'Ctrl+=')).toBe(true);
    expect(matchesShortcut(key({ key: '=', ctrlKey: true }), 'Ctrl+=')).toBe(true);
  });

  it('reads pane numbers', () => {
    expect(paneNumberFor(key({ key: '3', ctrlKey: true }))).toBe(3);
    expect(paneNumberFor(key({ key: '9', ctrlKey: true }))).toBeNull();
    expect(paneNumberFor(key({ key: '3' }))).toBeNull();
  });
});

describe('shortcut table', () => {
  it('binds every listed shortcut to an action', () => {
    for (const shortcut of SHORTCUTS) {
      if (shortcut.passive) continue;
      expect(SHORTCUT_ACTION_IDS, `${shortcut.id} has no action`).toContain(shortcut.id);
    }
  });
});
