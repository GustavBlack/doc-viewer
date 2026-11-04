import { describe, expect, it } from 'vitest';

import {
  DEFAULT_READING_PREFS,
  DEFAULT_SETTINGS,
  DEFAULT_THEME_FALLBACK,
  EXTENSION_THEME_DEFAULTS,
  FALLBACK_THEME_VARS,
  HIGHLIGHT_COLORS,
  THEME_VARIABLE_NAMES,
} from './defaults';

describe('theme contract', () => {
  it('has unique variable names', () => {
    expect(new Set(THEME_VARIABLE_NAMES).size).toBe(THEME_VARIABLE_NAMES.length);
    expect(THEME_VARIABLE_NAMES.length).toBeGreaterThan(30);
  });

  it('provides a fallback for every variable', () => {
    for (const key of THEME_VARIABLE_NAMES) {
      expect(FALLBACK_THEME_VARS[`--dv-${key}`], `missing fallback for ${key}`).toBeTruthy();
    }
  });

  it('keeps the fallback theme complete', () => {
    expect(Object.keys(DEFAULT_THEME_FALLBACK.vars).sort()).toEqual(
      THEME_VARIABLE_NAMES.map((key) => `--dv-${key}`).sort(),
    );
    expect(DEFAULT_THEME_FALLBACK.meta.id).toBe('warm-ink');
    expect(DEFAULT_THEME_FALLBACK.meta.builtin).toBe(true);
  });
});

describe('settings defaults', () => {
  it('uses the Warm Ink default and covers every document kind', () => {
    expect(DEFAULT_SETTINGS.defaultThemeId).toBe('warm-ink');
    expect(DEFAULT_SETTINGS.restoreSession).toBe(true);
    expect(DEFAULT_SETTINGS.recentLimit).toBeGreaterThan(0);
    expect(Object.keys(DEFAULT_SETTINGS.extensionThemes).sort()).toEqual(
      Object.keys(EXTENSION_THEME_DEFAULTS).sort(),
    );
  });

  it('assigns a theme to every kind', () => {
    for (const [kind, themeId] of Object.entries(EXTENSION_THEME_DEFAULTS)) {
      expect(themeId, `${kind} has no theme`).toBeTruthy();
      expect(themeId).toMatch(/^[a-z0-9-]+$/);
    }
  });
});

describe('reading and highlight defaults', () => {
  it('uses readable defaults', () => {
    expect(DEFAULT_READING_PREFS.fontFamily).toBe('theme');
    expect(DEFAULT_READING_PREFS.fontScale).toBe(1);
    expect(DEFAULT_READING_PREFS.lineHeight).toBeGreaterThanOrEqual(1.3);
    expect(DEFAULT_READING_PREFS.measure).toBeGreaterThanOrEqual(40);
    expect(DEFAULT_READING_PREFS.justify).toBe(false);
  });

  it('offers five highlight colors with unique IDs', () => {
    expect(HIGHLIGHT_COLORS).toHaveLength(5);
    expect(new Set(HIGHLIGHT_COLORS.map((color) => color.id)).size).toBe(5);
    for (const color of HIGHLIGHT_COLORS) {
      expect(color.cssVar).toMatch(/^--dv-hl-/);
    }
  });
});
