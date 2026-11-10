import { describe, expect, it } from 'vitest';

import { DEFAULT_READING_PREFS, DEFAULT_THEME_FALLBACK } from './defaults';
import { clampPrefs, effectivePrefs } from './prefs';

describe('clampPrefs', () => {
  it('clamps every numeric preference to its supported range', () => {
    const result = clampPrefs({
      fontFamily: 'serif',
      fontScale: 4,
      lineHeight: 0.5,
      letterSpacing: 1,
      measure: 5,
      paragraphSpacing: 9,
      justify: true,
      hyphenate: true,
    });

    expect(result.fontFamily).toBe('serif');
    expect(result.fontScale).toBe(1.8);
    expect(result.lineHeight).toBe(1.3);
    expect(result.letterSpacing).toBe(0.08);
    expect(result.measure).toBe(40);
    expect(result.paragraphSpacing).toBe(2);
    expect(result.justify).toBe(true);
    expect(result.hyphenate).toBe(true);
  });

  it('clamps low values and rounds measure', () => {
    const result = clampPrefs({
      ...DEFAULT_READING_PREFS,
      fontScale: 0.1,
      lineHeight: 4,
      letterSpacing: -1,
      measure: 68.6,
      paragraphSpacing: -1,
    });

    expect(result.fontScale).toBe(0.8);
    expect(result.lineHeight).toBe(2.2);
    expect(result.letterSpacing).toBe(-0.02);
    expect(result.measure).toBe(69);
    expect(result.paragraphSpacing).toBe(0);
  });

  it('falls back to the theme face for unknown typeface values', () => {
    const result = clampPrefs({
      ...DEFAULT_READING_PREFS,
      fontFamily: 'comic-sans' as never,
    });
    expect(result.fontFamily).toBe('theme');
  });
});

describe('effectivePrefs', () => {
  it('merges defaults, theme defaults, and per-theme overrides in order', () => {
    const theme = {
      ...DEFAULT_THEME_FALLBACK,
      defaults: {
        ...DEFAULT_READING_PREFS,
        fontFamily: 'serif' as const,
        measure: 72,
        lineHeight: 1.8,
      },
    };

    const result = effectivePrefs(theme, { measure: 80, fontScale: 1.2 });
    expect(result.fontFamily).toBe('serif');
    expect(result.measure).toBe(80);
    expect(result.fontScale).toBe(1.2);
    expect(result.lineHeight).toBe(1.8);
  });

  it('returns theme defaults when there are no overrides', () => {
    const result = effectivePrefs(DEFAULT_THEME_FALLBACK, undefined);
    expect(result).toEqual(DEFAULT_READING_PREFS);
  });

  it('clamps overrides after merging', () => {
    const result = effectivePrefs(DEFAULT_THEME_FALLBACK, { fontScale: 99, measure: 1 });
    expect(result.fontScale).toBe(1.8);
    expect(result.measure).toBe(40);
  });

  it('layers global preferences below per-theme overrides', () => {
    const result = effectivePrefs(
      DEFAULT_THEME_FALLBACK,
      { lineHeight: 2 },
      { lineHeight: 1.4, measure: 80 },
    );
    expect(result.lineHeight).toBe(2);
    expect(result.measure).toBe(80);
  });
});
