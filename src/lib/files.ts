import { kindForExtension, kindForFileName } from './formats';
import type { DocFile, DocKind } from './types';
import { uid } from './utils';

export { kindForExtension } from './formats';

/** Path prefix for a document that exists only in memory until its first save. */
export const NEW_FILE_PREFIX = 'new://';
export const NEW_TEXT_FILE_NAME = 'Text file.txt';

/** Plain-text documents (text, Markdown, and code/data) get the inline editor. */
const EDITABLE_KINDS = new Set<DocKind>(['text', 'markdown', 'code']);

export function isEditableFile(file: DocFile): boolean {
  return EDITABLE_KINDS.has(file.kind);
}

/** True until a new text file has been saved to disk. */
export function isNewFile(file: DocFile): boolean {
  return file.path.startsWith(NEW_FILE_PREFIX);
}

/** An empty in-memory TXT document, opened straight into edit mode. */
export function newTextFile(): DocFile {
  return {
    path: `${NEW_FILE_PREFIX}${NEW_TEXT_FILE_NAME}`,
    name: NEW_TEXT_FILE_NAME,
    ext: 'txt',
    size: 0,
    modified: Date.now(),
    key: uid(),
    kind: 'text',
  };
}

/** The full folder path, used as the save dialog's starting folder. */
export function folderOf(path: string): string {
  const clean = displayPath(path);
  const index = Math.max(clean.lastIndexOf('\\'), clean.lastIndexOf('/'));
  return index > 0 ? clean.slice(0, index) : '';
}

export function extensionOf(name: string): string {
  const index = name.lastIndexOf('.');
  if (index < 0 || index === name.length - 1) return '';
  return name.slice(index + 1).toLowerCase();
}

export function kindForName(name: string): DocKind | null {
  return kindForFileName(name) ?? kindForExtension(extensionOf(name));
}

export function groupForKind(kind: DocKind): string {
  return kind;
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  if (!timestamp) return 'Unknown';
  const delta = now - timestamp;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (delta < minute) return 'Just now';
  if (delta < hour) return `${Math.floor(delta / minute)} min ago`;
  if (delta < day) return `${Math.floor(delta / hour)} hr ago`;
  if (delta < 2 * day) return 'Yesterday';
  if (delta < 7 * day) return `${Math.floor(delta / day)} days ago`;

  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: new Date(timestamp).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric',
  });
}

/** Words in rendered text. Used by every viewer so counts agree. */
export function wordCount(text: string): number {
  const matches = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu);
  return matches ? matches.length : 0;
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / 230));
}

export function textStats(text: string): { words: number; minutes: number } {
  const words = wordCount(text);
  return { words, minutes: readingMinutes(words) };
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

/** Strip the Windows verbatim prefix that older versions stored. */
export function displayPath(path: string): string {
  if (path.startsWith('\\\\?\\UNC\\')) return `\\\\${path.slice(8)}`;
  if (path.startsWith('\\\\?\\')) return path.slice(4);
  return path;
}

export function parentFolder(path: string): string {
  const clean = displayPath(path);
  const parts = clean.split(/[\\/]/);
  parts.pop();
  return parts[parts.length - 1] ?? '';
}
