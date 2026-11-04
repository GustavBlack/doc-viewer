import type { DocKind } from './types';

const EXTENSION_KIND: Record<string, DocKind> = {
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'markdown',
  docx: 'docx',
  xlsx: 'spreadsheet',
  xls: 'spreadsheet',
  ods: 'spreadsheet',
  csv: 'spreadsheet',
  tsv: 'spreadsheet',
  pdf: 'pdf',
  xml: 'xml',
  xsd: 'xml',
  xsl: 'xml',
  xslt: 'xml',
  svg: 'xml',
  html: 'html',
  htm: 'html',
  txt: 'text',
  text: 'text',
  log: 'text',
  json: 'code',
  jsonc: 'code',
  yaml: 'code',
  yml: 'code',
  toml: 'code',
  ini: 'code',
  cfg: 'code',
  conf: 'code',
  js: 'code',
  jsx: 'code',
  mjs: 'code',
  cjs: 'code',
  ts: 'code',
  tsx: 'code',
  py: 'code',
  rs: 'code',
  go: 'code',
  java: 'code',
  c: 'code',
  h: 'code',
  cpp: 'code',
  hpp: 'code',
  cc: 'code',
  cs: 'code',
  css: 'code',
  scss: 'code',
  less: 'code',
  sh: 'code',
  bash: 'code',
  zsh: 'code',
  bat: 'code',
  cmd: 'code',
  ps1: 'code',
  sql: 'code',
  rb: 'code',
  php: 'code',
  swift: 'code',
  kt: 'code',
  lua: 'code',
  r: 'code',
  dart: 'code',
  vue: 'code',
  svelte: 'code',
  graphql: 'code',
  gql: 'code',
};

export function extensionOf(name: string): string {
  const index = name.lastIndexOf('.');
  if (index < 0 || index === name.length - 1) return '';
  return name.slice(index + 1).toLowerCase();
}

export function kindForExtension(ext: string): DocKind | null {
  return EXTENSION_KIND[ext.toLowerCase()] ?? null;
}

export function kindForName(name: string): DocKind | null {
  return kindForExtension(extensionOf(name));
}

export function groupForKind(kind: DocKind): string {
  return kind;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const decimals = unit === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[unit]}`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function formatRelativeTime(timestamp: number): string {
  if (!timestamp) return 'Unknown';
  const delta = Date.now() - timestamp;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (delta < minute) return 'Just now';
  if (delta < hour) return `${Math.floor(delta / minute)} min ago`;
  if (delta < day) return `${Math.floor(delta / hour)} hr ago`;
  if (delta < 7 * day) return `${Math.floor(delta / day)} days ago`;

  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: new Date(timestamp).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
}

export function formatDateForFilename(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function wordCount(text: string): number {
  const matches = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu);
  return matches ? matches.length : 0;
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / 230));
}

export function extensionLabel(ext: string): string {
  return ext ? ext.toUpperCase() : 'FILE';
}

export function isSupportedExtension(ext: string): boolean {
  return Boolean(kindForExtension(ext));
}

export function webFileKey(name: string, size: number, modified: number): string {
  const raw = `web:${name.toLowerCase()}:${size}:${modified}`;
  let hash = 0;
  for (let index = 0; index < raw.length; index += 1) {
    hash = (hash << 5) - hash + raw.charCodeAt(index);
    hash |= 0;
  }
  const normalized = Math.abs(hash).toString(16).padStart(8, '0');
  return `${normalized}${normalized}${normalized}${normalized}`.slice(0, 32);
}
