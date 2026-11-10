import { KIND_ORDER, kindLabel } from './formats';
import type {
  AutoScrollSpeed,
  DocKind,
  FontChoice,
  HighlightColor,
  ReadingPrefs,
  Settings,
  ThemeDef,
} from './types';

export const APP_NAME = 'Doc Viewer';
export const APP_VERSION: string = __APP_VERSION__;

/** Ordered slowest to quickest; the context-menu stepper cycles through this. */
export const AUTO_SCROLL_SPEEDS: AutoScrollSpeed[] = [
  'slow',
  'medium',
  'fast',
  'instant',
];

export const DEFAULT_READING_PREFS: ReadingPrefs = {
  fontFamily: 'theme',
  fontScale: 1,
  lineHeight: 1.7,
  letterSpacing: 0.005,
  measure: 68,
  paragraphSpacing: 0.9,
  justify: false,
  hyphenate: false,
};

/**
 * Optional per-format theme pairings. New installs open every format in the
 * default theme; Preferences > File Types can apply these with one click.
 */
export const SUGGESTED_THEME_PAIRINGS: Record<string, string> = {
  markdown: 'warm-ink',
  docx: 'ink-bone',
  spreadsheet: 'midnight-slate',
  pdf: 'graphite-rose',
  html: 'cool-linen',
  xml: 'terminal-sage',
  text: 'warm-ink',
  code: 'terminal-sage',
  image: 'graphite-rose',
  notebook: 'warm-ink',
  epub: 'paper-white',
  odt: 'ink-bone',
  pptx: 'midnight-slate',
  rtf: 'ink-bone',
};

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  defaultThemeId: 'warm-ink',
  extensionThemes: {},
  globalPrefs: {},
  prefsByTheme: {},
  smoothScroll: true,
  animations: true,
  autoScrollSpeed: 'slow',
  rememberThemePerType: true,
  recentLimit: 20,
  outlineWidth: 240,
  showStatusBar: true,
  shellTheme: 'default',
  uiDensity: 'standard',
  appearanceMode: 'manual',
  lightThemeId: 'paper-white',
  darkThemeId: 'warm-ink',
  autoReload: false,
};

export const HIGHLIGHT_COLORS: {
  id: HighlightColor;
  label: string;
  cssVar: string;
}[] = [
  { id: 'amber', label: 'Amber', cssVar: '--dv-hl-amber' },
  { id: 'sage', label: 'Sage', cssVar: '--dv-hl-sage' },
  { id: 'rose', label: 'Rose', cssVar: '--dv-hl-rose' },
  { id: 'sky', label: 'Sky', cssVar: '--dv-hl-sky' },
  { id: 'violet', label: 'Violet', cssVar: '--dv-hl-violet' },
];

export const FONT_STACKS: Record<string, string> = {
  theme: 'var(--dv-font-body)',
  sans: '"Inter Variable", "Segoe UI", system-ui, sans-serif',
  serif: '"Literata Variable", "Source Serif 4 Variable", Georgia, serif',
  mono: '"JetBrains Mono Variable", Consolas, "Courier New", monospace',
  newsreader: '"Newsreader Variable", Georgia, serif',
  plex: '"IBM Plex Sans Variable", "Segoe UI", system-ui, sans-serif',
  atkinson: '"Atkinson Hyperlegible Next Variable", "Segoe UI", system-ui, sans-serif',
};

export const FONT_CHOICES: { value: FontChoice; label: string; note: string }[] = [
  { value: 'theme', label: 'Theme default', note: 'Follow this theme' },
  { value: 'sans', label: 'Inter', note: 'Sans · neutral' },
  { value: 'serif', label: 'Literata', note: 'Serif · warm' },
  { value: 'mono', label: 'JetBrains Mono', note: 'Mono · technical' },
  { value: 'newsreader', label: 'Newsreader', note: 'Serif · editorial' },
  { value: 'plex', label: 'IBM Plex Sans', note: 'Sans · technical' },
  { value: 'atkinson', label: 'Atkinson Hyperlegible', note: 'Sans · high legibility' },
];

export const KIND_LABELS: Record<DocKind, string> = Object.fromEntries(
  KIND_ORDER.map((kind) => [kind, kindLabel(kind)]),
) as Record<DocKind, string>;

/**
 * The complete theme variable contract. Built-in and custom themes must define
 * these keys; the parser falls back to Warm Ink for anything missing.
 */
export const THEME_VARIABLE_NAMES = [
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
  'font-body',
  'font-ui',
  'font-mono',
  'reading-size',
  'line-height',
  'letter-spacing',
  'measure',
  'paragraph-gap',
  'radius-sm',
  'radius-md',
  'radius-lg',
  'shadow',
  'scrollbar',
  'scrollbar-hover',
] as const;

/**
 * Tokens a theme may define but does not have to. Missing ones fall back to
 * values derived from the required palette, so older themes stay valid.
 */
export const OPTIONAL_THEME_VARIABLE_NAMES = [
  'danger',
  'success',
  'warning',
  'syn-keyword',
  'syn-string',
  'syn-number',
  'syn-comment',
  'syn-function',
  'syn-type',
] as const;

export const FALLBACK_THEME_VARS: Record<string, string> = {
  '--dv-bg': '#121212',
  '--dv-bg-alt': '#131514',
  '--dv-surface': '#1F201F',
  '--dv-surface-alt': '#202120',
  '--dv-inset': '#181A19',
  '--dv-text': '#D8D0CB',
  '--dv-text-secondary': '#A99E98',
  '--dv-text-tertiary': '#726B68',
  '--dv-text-disabled': '#454442',
  '--dv-border': '#2A2C2A',
  '--dv-border-strong': '#2E2E2B',
  '--dv-accent': '#C99A6B',
  '--dv-accent-text': '#121212',
  '--dv-link': '#C99A6B',
  '--dv-selection': 'rgba(201, 154, 107, 0.28)',
  '--dv-code-bg': '#181A19',
  '--dv-code-text': '#D1D3D2',
  '--dv-quote': '#A99E98',
  '--dv-hl-amber': 'rgba(201, 154, 107, 0.30)',
  '--dv-hl-sage': 'rgba(143, 174, 139, 0.30)',
  '--dv-hl-rose': 'rgba(192, 142, 155, 0.30)',
  '--dv-hl-sky': 'rgba(127, 180, 201, 0.30)',
  '--dv-hl-violet': 'rgba(183, 154, 201, 0.30)',
  '--dv-font-body': '"Inter Variable", "Segoe UI", system-ui, sans-serif',
  '--dv-font-ui': '"Inter Variable", "Segoe UI", system-ui, sans-serif',
  '--dv-font-mono': '"JetBrains Mono Variable", Consolas, monospace',
  '--dv-reading-size': '18px',
  '--dv-line-height': '1.7',
  '--dv-letter-spacing': '0.005em',
  '--dv-measure': '68ch',
  '--dv-paragraph-gap': '0.9em',
  '--dv-radius-sm': '6px',
  '--dv-radius-md': '12px',
  '--dv-radius-lg': '16px',
  '--dv-shadow': '0 18px 48px rgba(0, 0, 0, 0.34)',
  '--dv-scrollbar': '#2A2C2A',
  '--dv-scrollbar-hover': '#454442',
};

export const DEFAULT_THEME_FALLBACK: ThemeDef = {
  meta: {
    id: 'warm-ink',
    name: 'Warm Ink',
    appearance: 'dark',
    description: 'Warm charcoal and muted amber. The default reading room.',
    author: 'Gustav Rlo',
    version: '1.0.0',
    swatches: ['#121212', '#1F201F', '#D8D0CB', '#C99A6B'],
    builtin: true,
    order: 1,
  },
  vars: { ...FALLBACK_THEME_VARS },
  rawCss: '',
  defaults: { ...DEFAULT_READING_PREFS },
};

/** Encodings offered by "Reopen with encoding". Labels are WHATWG names. */
export const ENCODING_CHOICES: { value: string; label: string }[] = [
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'utf-16le', label: 'UTF-16 LE' },
  { value: 'utf-16be', label: 'UTF-16 BE' },
  { value: 'windows-1252', label: 'Western (Windows-1252)' },
  { value: 'windows-1251', label: 'Cyrillic (Windows-1251)' },
  { value: 'windows-1250', label: 'Central European (Windows-1250)' },
  { value: 'iso-8859-1', label: 'Latin-1 (ISO-8859-1)' },
  { value: 'shift_jis', label: 'Japanese (Shift_JIS)' },
  { value: 'gbk', label: 'Chinese Simplified (GBK)' },
  { value: 'big5', label: 'Chinese Traditional (Big5)' },
  { value: 'euc-kr', label: 'Korean (EUC-KR)' },
];

/** Document size above which the text viewer switches to its virtual mode. */
export const VIRTUAL_TEXT_CHARS = 300_000;
export const VIRTUAL_TEXT_LINES = 5_000;
/** Above this, syntax colouring is off by default in the text viewer. */
export const MAX_HIGHLIGHT_CHARS = 2_000_000;
