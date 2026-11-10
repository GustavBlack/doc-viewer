import {
  DEFAULT_THEME_FALLBACK,
  FALLBACK_THEME_VARS,
  FONT_STACKS,
  OPTIONAL_THEME_VARIABLE_NAMES,
  THEME_VARIABLE_NAMES,
} from './defaults';
import type { ReadingPrefs, ThemeDef, ThemeMeta } from './types';
import { clamp } from './utils';

const META_PATTERN = /\/\*\s*@docviewer-theme\s*([\s\S]*?)\*\//;
const DECLARATION_PATTERN = /--dv-([a-z0-9-]+)\s*:\s*([^;]+);/g;

const COLOR_VARIABLES = new Set([
  'bg',
  'bg-alt',
  'surface',
  'surface-alt',
  'inset',
  'text',
  'text-secondary',
  'text-tertiary',
  'text-disabled',
  'border',
  'border-strong',
  'accent',
  'accent-text',
  'link',
  'selection',
  'code-bg',
  'code-text',
  'quote',
  'hl-amber',
  'hl-sage',
  'hl-rose',
  'hl-sky',
  'hl-violet',
  'scrollbar',
  'scrollbar-hover',
  ...OPTIONAL_THEME_VARIABLE_NAMES,
]);

const FONT_VARIABLES = new Set(['font-body', 'font-ui', 'font-mono']);
const LENGTH_VARIABLES = new Set([
  'reading-size',
  'letter-spacing',
  'measure',
  'paragraph-gap',
  'radius-sm',
  'radius-md',
  'radius-lg',
]);
const NUMBER_VARIABLES = new Set(['line-height']);

const COLOR_PATTERN = /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|transparent)$/i;
const LENGTH_PATTERN = /^-?\d+(\.\d+)?(px|rem|em|ch|%|pt|vh|vw)?$/i;
const NUMBER_PATTERN = /^\d+(\.\d+)?$/;
const FONT_PATTERN = /^[a-z0-9\s,'"_.-]+$/i;

const ALLOWED_VARIABLE_KEYS = new Set<string>([
  ...THEME_VARIABLE_NAMES,
  ...OPTIONAL_THEME_VARIABLE_NAMES,
]);

export interface ThemeParseResult {
  theme: ThemeDef;
  warnings: string[];
}

function validateValue(key: string, value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 300) return false;
  if (/url\s*\(/i.test(trimmed) || /[<>;]/.test(trimmed)) return false;

  if (COLOR_VARIABLES.has(key)) return COLOR_PATTERN.test(trimmed);
  if (FONT_VARIABLES.has(key)) return FONT_PATTERN.test(trimmed);
  if (LENGTH_VARIABLES.has(key)) return LENGTH_PATTERN.test(trimmed);
  if (NUMBER_VARIABLES.has(key)) return NUMBER_PATTERN.test(trimmed);
  if (key === 'shadow') return true;
  return false;
}

function parseMeta(raw: string, builtin: boolean): ThemeMeta {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch (error) {
    throw new Error(`Theme metadata is not valid JSON: ${(error as Error).message}`, {
      cause: error,
    });
  }

  const id = typeof data.id === 'string' ? data.id.trim() : '';
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(id)) {
    throw new Error('Theme id must use lowercase letters, digits, and hyphens (2-64 characters).');
  }
  if (!name) {
    throw new Error('Theme metadata needs a name.');
  }

  const appearance = data.appearance === 'light' ? 'light' : 'dark';
  const swatches = Array.isArray(data.swatches)
    ? data.swatches.filter((swatch): swatch is string => typeof swatch === 'string').slice(0, 5)
    : [];
  const branch = typeof data.branch === 'string' ? data.branch.trim().toLowerCase() : '';

  return {
    id,
    name,
    appearance,
    description:
      typeof data.description === 'string' ? data.description.trim() : 'A Doc Viewer theme.',
    author: typeof data.author === 'string' ? data.author.trim() : 'Unknown',
    version: typeof data.version === 'string' ? data.version.trim() : '1.0.0',
    swatches,
    builtin,
    order: typeof data.order === 'number' ? data.order : 100,
    ...(branch ? { branch } : {}),
  };
}

function extractVariables(css: string): { vars: Record<string, string>; warnings: string[] } {
  const vars: Record<string, string> = {};
  const warnings: string[] = [];
  let match: RegExpExecArray | null;

  DECLARATION_PATTERN.lastIndex = 0;
  while ((match = DECLARATION_PATTERN.exec(css)) !== null) {
    const key = match[1];
    const value = match[2].trim();

    if (!ALLOWED_VARIABLE_KEYS.has(key)) {
      warnings.push(`Ignored unsupported theme variable --dv-${key}.`);
      continue;
    }

    if (!validateValue(key, value)) {
      warnings.push(`Ignored invalid value for --dv-${key}.`);
      continue;
    }

    vars[`--dv-${key}`] = value;
  }

  for (const key of THEME_VARIABLE_NAMES) {
    const token = `--dv-${key}`;
    if (!vars[token]) {
      vars[token] = FALLBACK_THEME_VARS[token];
      warnings.push(`Missing ${token}; used the Warm Ink fallback.`);
    }
  }

  return { vars, warnings };
}

function parsePx(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return fallback;
  if (value.endsWith('rem')) return parsed * 16;
  if (value.endsWith('pt')) return parsed * (96 / 72);
  return parsed;
}

function parseEm(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function defaultsFromVars(vars: Record<string, string>): ReadingPrefs {
  const readingSize = parsePx(vars['--dv-reading-size'], 18);
  const lineHeight = Number.parseFloat(vars['--dv-line-height'] ?? '1.7');
  const letterSpacingRaw = vars['--dv-letter-spacing'] ?? '0.005em';
  const letterSpacing = letterSpacingRaw.endsWith('px')
    ? Number.parseFloat(letterSpacingRaw) / readingSize
    : parseEm(letterSpacingRaw, 0.005);
  const measure = Number.parseFloat(vars['--dv-measure'] ?? '68');

  return {
    fontFamily: 'theme',
    fontScale: 1,
    lineHeight: Number.isFinite(lineHeight) ? lineHeight : 1.7,
    letterSpacing: Number.isFinite(letterSpacing) ? letterSpacing : 0.005,
    measure: Number.isFinite(measure) ? measure : 68,
    paragraphSpacing: parseEm(vars['--dv-paragraph-gap'], 0.9),
    justify: false,
    hyphenate: false,
  };
}

export function parseThemeCss(css: string, builtin: boolean): ThemeParseResult {
  const metaMatch = css.match(META_PATTERN);
  if (!metaMatch) {
    throw new Error(
      'Theme files need a /* @docviewer-theme { ... } */ metadata block at the top.',
    );
  }

  const meta = parseMeta(metaMatch[1], builtin);
  const { vars, warnings } = extractVariables(css);
  const defaults = defaultsFromVars(vars);

  if (meta.swatches.length === 0) {
    meta.swatches = [
      vars['--dv-bg'],
      vars['--dv-surface'],
      vars['--dv-text'],
      vars['--dv-accent'],
    ];
  }

  return {
    theme: {
      meta,
      vars,
      rawCss: canonicalThemeCss(meta, vars),
      defaults,
    },
    warnings,
  };
}

export function canonicalThemeCss(meta: ThemeMeta, vars: Record<string, string>): string {
  const metadata = {
    id: meta.id,
    name: meta.name,
    appearance: meta.appearance,
    description: meta.description,
    author: meta.author,
    version: meta.version,
    order: meta.order,
    ...(meta.branch ? { branch: meta.branch } : {}),
    swatches: meta.swatches,
  };

  const lines = Object.keys(vars)
    .sort()
    .map((key) => `  ${key}: ${vars[key]};`);

  return `/* @docviewer-theme\n${JSON.stringify(metadata, null, 2)}\n*/\n:root {\n${lines.join('\n')}\n}\n`;
}

export function sanitizeThemeCss(css: string): string {
  if (css.length > 256 * 1024) {
    throw new Error('A theme must be smaller than 256 KB.');
  }

  const lower = css.toLowerCase();
  if (
    lower.includes('@import') ||
    lower.includes('url(') ||
    lower.includes('<script') ||
    lower.includes('javascript:') ||
    lower.includes('expression(')
  ) {
    throw new Error(
      'Themes may only contain Doc Viewer CSS variables. External resources and scripts are not allowed.',
    );
  }

  const { theme, warnings } = parseThemeCss(css, false);
  if (warnings.length > 0 && Object.keys(theme.vars).length === 0) {
    throw new Error('That file does not contain a usable Doc Viewer theme.');
  }
  return canonicalThemeCss(theme.meta, theme.vars);
}

export function applyThemeVars(element: HTMLElement, vars: Record<string, string>): void {
  for (const [key, value] of Object.entries(vars)) {
    element.style.setProperty(key, value);
  }
}

export function resolveReadingVars(
  theme: ThemeDef,
  prefs: ReadingPrefs,
): Record<string, string> {
  const baseSize = parsePx(theme.vars['--dv-reading-size'], 18);
  return {
    ...theme.vars,
    '--dv-font-reading': FONT_STACKS[prefs.fontFamily] ?? FONT_STACKS.theme,
    '--dv-reading-size': `${(baseSize * clamp(prefs.fontScale, 0.8, 1.8)).toFixed(2)}px`,
    '--dv-line-height': String(clamp(prefs.lineHeight, 1.3, 2.2)),
    '--dv-letter-spacing': `${clamp(prefs.letterSpacing, -0.02, 0.08).toFixed(3)}em`,
    '--dv-measure': `${Math.round(clamp(prefs.measure, 40, 100))}ch`,
    '--dv-paragraph-gap': `${clamp(prefs.paragraphSpacing, 0, 2).toFixed(2)}em`,
    '--dv-justify': prefs.justify ? 'justify' : 'start',
    '--dv-hyphenate': prefs.hyphenate ? 'auto' : 'manual',
    // Opaque highlight colours for swatches and underline accents (D11).
    '--dv-hl-amber-solid': solidColor(theme.vars['--dv-hl-amber'] ?? ''),
    '--dv-hl-sage-solid': solidColor(theme.vars['--dv-hl-sage'] ?? ''),
    '--dv-hl-rose-solid': solidColor(theme.vars['--dv-hl-rose'] ?? ''),
    '--dv-hl-sky-solid': solidColor(theme.vars['--dv-hl-sky'] ?? ''),
    '--dv-hl-violet-solid': solidColor(theme.vars['--dv-hl-violet'] ?? ''),
  };
}

const BUILTIN_MODULES = import.meta.glob('../themes/*.css', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

export function loadBuiltinThemes(): { themes: ThemeDef[]; warnings: string[] } {
  const themes: ThemeDef[] = [];
  const warnings: string[] = [];

  for (const [path, css] of Object.entries(BUILTIN_MODULES)) {
    try {
      const result = parseThemeCss(css, true);
      themes.push(result.theme);
      for (const warning of result.warnings) {
        warnings.push(`${path}: ${warning}`);
      }
    } catch (error) {
      warnings.push(`${path}: ${(error as Error).message}`);
    }
  }

  if (themes.length === 0) {
    themes.push(DEFAULT_THEME_FALLBACK);
  }

  themes.sort((left, right) => {
    if (left.meta.order !== right.meta.order) return left.meta.order - right.meta.order;
    return left.meta.name.localeCompare(right.meta.name);
  });

  return { themes, warnings };
}

export function findTheme(themes: ThemeDef[], id: string): ThemeDef {
  return themes.find((theme) => theme.meta.id === id) ?? themes[0] ?? DEFAULT_THEME_FALLBACK;
}

/** Drop the alpha channel so swatches show the hue at full strength. */
function solidColor(value: string): string {
  const match = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(value);
  return match ? `rgb(${match[1]}, ${match[2]}, ${match[3]})` : value;
}
