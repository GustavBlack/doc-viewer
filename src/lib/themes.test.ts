import { describe, expect, it } from 'vitest';

import {
  DEFAULT_THEME_FALLBACK,
  FALLBACK_THEME_VARS,
  THEME_VARIABLE_NAMES,
} from './defaults';
import {
  canonicalThemeCss,
  defaultsFromVars,
  loadBuiltinThemes,
  parseThemeCss,
  sanitizeThemeCss,
} from './themes';

const MINIMAL_THEME = `/* @docviewer-theme
{
  "id": "test-theme",
  "name": "Test Theme",
  "appearance": "dark",
  "description": "A test theme.",
  "author": "Tests",
  "version": "1.0.0",
  "order": 99
}
*/
:root {
  --dv-bg: #101010;
  --dv-text: #F0F0F0;
  --dv-accent: #CCAA88;
  --dv-accent-text: #101010;
  --dv-reading-size: 20px;
  --dv-line-height: 1.8;
  --dv-measure: 70ch;
  --dv-paragraph-gap: 1em;
  --dv-letter-spacing: 0.01em;
}
`;

function parseHex(value: string): [number, number, number] | null {
  const match = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  const hex = match[1];
  if (hex.length === 3) {
    return [
      Number.parseInt(hex[0] + hex[0], 16),
      Number.parseInt(hex[1] + hex[1], 16),
      Number.parseInt(hex[2] + hex[2], 16),
    ];
  }
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ];
}

function luminance(value: string): number {
  const rgb = parseHex(value);
  if (!rgb) throw new Error(`Expected a hex color, received ${value}`);
  const [red, green, blue] = rgb.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(foreground: string, background: string): number {
  const first = luminance(foreground);
  const second = luminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('parseThemeCss', () => {
  it('parses metadata and fills missing variables with Warm Ink fallbacks', () => {
    const result = parseThemeCss(MINIMAL_THEME, false);

    expect(result.theme.meta.id).toBe('test-theme');
    expect(result.theme.meta.name).toBe('Test Theme');
    expect(result.theme.meta.appearance).toBe('dark');
    expect(result.theme.meta.builtin).toBe(false);
    expect(result.theme.vars['--dv-bg']).toBe('#101010');
    expect(result.theme.vars['--dv-text']).toBe('#F0F0F0');
    expect(result.theme.vars['--dv-border']).toBe(FALLBACK_THEME_VARS['--dv-border']);
    expect(result.warnings.some((warning) => warning.includes('--dv-border'))).toBe(true);
  });

  it('rejects missing or invalid metadata', () => {
    expect(() => parseThemeCss(':root { --dv-bg: #000; }', false)).toThrow(/metadata block/i);
    expect(() =>
      parseThemeCss(
        '/* @docviewer-theme {"id":"Bad ID","name":"Bad"} */ :root { --dv-bg: #000; }',
        false,
      ),
    ).toThrow(/lowercase letters/i);
    expect(() =>
      parseThemeCss('/* @docviewer-theme {"id":"ok-theme"} */ :root {}', false),
    ).toThrow(/needs a name/i);
  });

  it('ignores unsupported and invalid declarations', () => {
    const css = MINIMAL_THEME.replace(
      '--dv-bg: #101010;',
      '--dv-bg: url(https://example.com/x.png); --dv-unknown: red; --dv-text: #F0F0F0;',
    );
    const result = parseThemeCss(css, false);
    expect(result.theme.vars['--dv-bg']).toBe(FALLBACK_THEME_VARS['--dv-bg']);
    expect(result.warnings.some((warning) => warning.includes('--dv-unknown'))).toBe(true);
    expect(result.warnings.some((warning) => warning.includes('invalid value'))).toBe(true);
  });

  it('derives reading defaults from CSS variables', () => {
    const result = parseThemeCss(MINIMAL_THEME, false);
    expect(result.theme.defaults.fontScale).toBe(1);
    expect(result.theme.defaults.lineHeight).toBe(1.8);
    expect(result.theme.defaults.measure).toBe(70);
    expect(result.theme.defaults.paragraphSpacing).toBe(1);
    expect(result.theme.defaults.letterSpacing).toBeCloseTo(0.01);
  });

  it('uses swatches from metadata and falls back to theme colors', () => {
    const withSwatches = parseThemeCss(MINIMAL_THEME, false);
    expect(withSwatches.theme.meta.swatches.length).toBeGreaterThan(0);

    const withoutSwatches = parseThemeCss(
      MINIMAL_THEME.replace(/"order": 99/, '"order": 99, "swatches": []'),
      false,
    );
    expect(withoutSwatches.theme.meta.swatches).toEqual([
      '#101010',
      FALLBACK_THEME_VARS['--dv-surface'],
      '#F0F0F0',
      '#CCAA88',
    ]);
  });

  it('canonicalizes a theme and round-trips it', () => {
    const first = parseThemeCss(MINIMAL_THEME, false).theme;
    const canonical = canonicalThemeCss(first.meta, first.vars);
    const second = parseThemeCss(canonical, false).theme;

    expect(second.meta).toEqual(first.meta);
    expect(second.vars).toEqual(first.vars);
    expect(canonical).toContain('/* @docviewer-theme');
    expect(canonical).toContain('--dv-bg: #101010;');
  });
});

describe('sanitizeThemeCss', () => {
  it('returns canonical CSS for a valid theme', () => {
    const sanitized = sanitizeThemeCss(MINIMAL_THEME);
    expect(sanitized).toContain('/* @docviewer-theme');
    expect(sanitized).toContain('--dv-bg: #101010;');
  });

  it.each([
    ['@import', MINIMAL_THEME + '\n@import url("https://example.com/x.css");'],
    ['url()', MINIMAL_THEME.replace('#101010', 'url(https://example.com/x.png)')],
    ['<script', MINIMAL_THEME + '\n<script>alert(1)</script>'],
    ['javascript:', MINIMAL_THEME.replace('#101010', 'javascript:alert(1)')],
    ['expression(', MINIMAL_THEME.replace('1em', 'expression(alert(1))')],
  ])('rejects %s', (_label, css) => {
    expect(() => sanitizeThemeCss(css)).toThrow(/External resources and scripts|invalid value/i);
  });

  it('rejects oversized themes', () => {
    expect(() => sanitizeThemeCss('x'.repeat(256 * 1024 + 1))).toThrow(/256 KB/i);
  });
});

describe('defaultsFromVars', () => {
  it('converts rem and pt sizes and px letter spacing', () => {
    const defaults = defaultsFromVars({
      '--dv-reading-size': '1.25rem',
      '--dv-line-height': '1.9',
      '--dv-letter-spacing': '1px',
      '--dv-measure': '75ch',
      '--dv-paragraph-gap': '0.75em',
    });

    expect(defaults.lineHeight).toBe(1.9);
    expect(defaults.measure).toBe(75);
    expect(defaults.paragraphSpacing).toBe(0.75);
    expect(defaults.letterSpacing).toBeCloseTo(1 / 20);
  });
});

describe('built-in themes', () => {
  const { themes, warnings } = loadBuiltinThemes();

  it('loads all sixteen built-in themes without warnings', () => {
    expect(themes).toHaveLength(16);
    expect(warnings).toEqual([]);
    expect(new Set(themes.map((theme) => theme.meta.id)).size).toBe(16);
  });

  it('defines the complete variable contract for every theme', () => {
    for (const theme of themes) {
      for (const key of THEME_VARIABLE_NAMES) {
        expect(theme.vars[`--dv-${key}`], `${theme.meta.id} is missing --dv-${key}`).toBeTruthy();
      }
    }
  });

  it('has eleven dark themes and five light themes', () => {
    expect(themes.filter((theme) => theme.meta.appearance === 'dark')).toHaveLength(11);
    expect(themes.filter((theme) => theme.meta.appearance === 'light')).toHaveLength(5);
  });

  it('marks the moca branch themes', () => {
    const moca = themes.filter((theme) => theme.meta.branch === 'moca');
    expect(moca.map((theme) => theme.meta.id)).toEqual(['tech-moca', 'tech-moca-light']);
  });

  it('round-trips branch metadata through canonical CSS', () => {
    const withBranch = `/* @docviewer-theme
{
  "id": "branch-theme",
  "name": "Branch Theme",
  "appearance": "dark",
  "description": "A branch test theme.",
  "author": "Tests",
  "version": "1.0.0",
  "order": 98,
  "branch": "moca"
}
*/
:root {
  --dv-bg: #101010;
  --dv-text: #F0F0F0;
}
`;
    const first = parseThemeCss(withBranch, false).theme;
    const second = parseThemeCss(canonicalThemeCss(first.meta, first.vars), false).theme;
    expect(first.meta.branch).toBe('moca');
    expect(second.meta.branch).toBe('moca');
    expect(second.meta).toEqual(first.meta);
  });

  it('meets the contrast contract for every theme', () => {
    for (const theme of themes) {
      const background = theme.vars['--dv-bg'];
      const pairs: Array<[string, string, number, string]> = [
        [theme.vars['--dv-text'], background, 7, 'body text'],
        [theme.vars['--dv-text-secondary'], background, 4.5, 'secondary text'],
        [theme.vars['--dv-text-tertiary'], background, 3, 'tertiary text'],
        [theme.vars['--dv-link'], background, 4.5, 'link'],
        [theme.vars['--dv-accent-text'], theme.vars['--dv-accent'], 4.5, 'accent button text'],
      ];

      for (const [foreground, backdrop, minimum, label] of pairs) {
        const ratio = contrast(foreground, backdrop);
        expect(
          ratio,
          `${theme.meta.id} ${label} contrast ${ratio.toFixed(2)} is below ${minimum}`,
        ).toBeGreaterThanOrEqual(minimum);
      }
    }
  });

  it('keeps functional and secondary text readable on every surface (D4)', () => {
    const surfaces = ['--dv-bg', '--dv-bg-alt', '--dv-surface', '--dv-surface-alt', '--dv-inset'];
    for (const theme of themes) {
      for (const surface of surfaces) {
        const backdrop = theme.vars[surface];
        const secondary = contrast(theme.vars['--dv-text-secondary'], backdrop);
        expect(secondary, `${theme.meta.id} secondary on ${surface} is ${secondary.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
      }
      // Tertiary is decorative now (kickers, dividers, markers); it only sits on these.
      for (const surface of ['--dv-bg', '--dv-bg-alt', '--dv-surface']) {
        const tertiary = contrast(theme.vars['--dv-text-tertiary'], theme.vars[surface]);
        expect(tertiary, `${theme.meta.id} tertiary on ${surface} is ${tertiary.toFixed(2)}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('accepts optional tokens without warnings (D11)', () => {
    const css = `/* @docviewer-theme
{ "id": "optional-test", "name": "Optional", "appearance": "dark" }
*/
:root { --dv-bg: #101010; --dv-text: #F0F0F0; --dv-danger: #ff5555; --dv-syn-keyword: #88aaff; }
`;
    const { theme, warnings } = parseThemeCss(css, false);
    expect(theme.vars['--dv-danger']).toBe('#ff5555');
    expect(theme.vars['--dv-syn-keyword']).toBe('#88aaff');
    expect(warnings.some((warning) => warning.includes('danger') || warning.includes('syn-'))).toBe(false);
  });

  it('keeps the fallback theme in sync with the token list', () => {
    expect(Object.keys(DEFAULT_THEME_FALLBACK.vars).sort()).toEqual(
      THEME_VARIABLE_NAMES.map((key) => `--dv-${key}`).sort(),
    );
  });
});
