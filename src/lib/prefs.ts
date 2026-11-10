import { DEFAULT_READING_PREFS, FONT_STACKS } from './defaults';
import type { ReadingPrefs, ThemeDef } from './types';
import { clamp } from './utils';

export function clampPrefs(prefs: ReadingPrefs): ReadingPrefs {
  return {
    fontFamily: prefs.fontFamily in FONT_STACKS ? prefs.fontFamily : 'theme',
    fontScale: clamp(prefs.fontScale, 0.8, 1.8),
    lineHeight: clamp(prefs.lineHeight, 1.3, 2.2),
    letterSpacing: clamp(prefs.letterSpacing, -0.02, 0.08),
    measure: Math.round(clamp(prefs.measure, 40, 100)),
    paragraphSpacing: clamp(prefs.paragraphSpacing, 0, 2),
    justify: Boolean(prefs.justify),
    hyphenate: Boolean(prefs.hyphenate),
  };
}

/**
 * Merge order: app defaults, the theme's own reading profile, preferences set
 * for every theme, then preferences set for this theme.
 */
export function effectivePrefs(
  theme: ThemeDef,
  overrides: Partial<ReadingPrefs> | undefined,
  global?: Partial<ReadingPrefs>,
): ReadingPrefs {
  return clampPrefs({
    ...DEFAULT_READING_PREFS,
    ...theme.defaults,
    ...(global ?? {}),
    ...(overrides ?? {}),
  });
}
