import { describe, expect, it } from 'vitest';

import {
  displayPath,
  extensionOf,
  folderOf,
  formatRelativeTime,
  groupForKind,
  isEditableFile,
  isNewFile,
  kindForExtension,
  kindForName,
  NEW_TEXT_FILE_NAME,
  newTextFile,
  parentFolder,
  readingMinutes,
  textStats,
  webFileKey,
  wordCount,
} from './files';
import { ASSOCIATED_EXTENSIONS, KIND_ORDER, SUPPORTED_EXTENSIONS, extensionsForKind } from './formats';
import type { DocFile, DocKind } from './types';

const withKind = (kind: DocKind): DocFile => ({ kind } as DocFile);

describe('extension mapping', () => {
  it('maps common formats case-insensitively', () => {
    expect(kindForName('README.MD')).toBe('markdown');
    expect(kindForName('report.docx')).toBe('docx');
    expect(kindForName('macro.xlsm')).toBe('spreadsheet');
    expect(kindForName('binary.xlsb')).toBe('spreadsheet');
    expect(kindForName('table.csv')).toBe('spreadsheet');
    expect(kindForName('paper.pdf')).toBe('pdf');
    expect(kindForName('icon.svg')).toBe('xml');
    expect(kindForName('page.xhtml')).toBe('html');
    expect(kindForName('notes.txt')).toBe('text');
    expect(kindForName('events.jsonl')).toBe('code');
    expect(kindForName('photo.JPG')).toBe('image');
    expect(kindForName('analysis.ipynb')).toBe('notebook');
    expect(kindForName('novel.epub')).toBe('epub');
    expect(kindForName('letter.odt')).toBe('odt');
    expect(kindForName('deck.pptx')).toBe('pptx');
    expect(kindForName('memo.rtf')).toBe('rtf');
  });

  it('recognises well-known file names without extensions', () => {
    expect(kindForName('Dockerfile')).toBe('code');
    expect(kindForName('LICENSE')).toBe('text');
    expect(kindForName('.gitignore')).toBe('code');
  });

  it('returns null for unknown or missing extensions', () => {
    expect(kindForName('archive.zip')).toBeNull();
    expect(kindForName('binary')).toBeNull();
    expect(kindForExtension('')).toBeNull();
    expect(extensionOf('file.')).toBe('');
  });

  it('keeps the registry consistent', () => {
    expect(new Set(SUPPORTED_EXTENSIONS).size).toBe(SUPPORTED_EXTENSIONS.length);
    for (const ext of ASSOCIATED_EXTENSIONS) expect(SUPPORTED_EXTENSIONS, ext).toContain(ext);
    for (const kind of KIND_ORDER) expect(extensionsForKind(kind).length, kind).toBeGreaterThan(0);
    expect(groupForKind('pdf')).toBe('pdf');
  });
});

describe('formatting', () => {
  it('formats relative times', () => {
    const now = Date.UTC(2026, 10, 10, 12);
    expect(formatRelativeTime(now - 10_000, now)).toBe('Just now');
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe('3 hr ago');
    expect(formatRelativeTime(now - 30 * 3_600_000, now)).toBe('Yesterday');
    expect(formatRelativeTime(0, now)).toBe('Unknown');
  });

  it('counts words in prose and code-like text', () => {
    expect(wordCount('Hello, world. It’s fine.')).toBe(4);
    expect(wordCount('')).toBe(0);
    expect(readingMinutes(10)).toBe(1);
    expect(textStats('one two three')).toEqual({ words: 3, minutes: 1 });
  });

  it('removes the verbatim path prefix', () => {
    expect(displayPath(String.raw`\\?\D:\docs\a.md`)).toBe(String.raw`D:\docs\a.md`);
    expect(displayPath(String.raw`\\?\UNC\server\share\a.md`)).toBe(String.raw`\\server\share\a.md`);
    expect(displayPath(String.raw`D:\docs\a.md`)).toBe(String.raw`D:\docs\a.md`);
    expect(parentFolder(String.raw`\\?\D:\docs\guide\a.md`)).toBe('guide');
  });

  it('builds stable web keys', () => {
    const key = webFileKey('a.md', 10, 5);
    expect(key).toHaveLength(32);
    expect(webFileKey('A.MD', 10, 5)).toBe(key);
  });

  it('finds the full folder for the save dialog', () => {
    expect(folderOf(String.raw`D:\docs\guide\a.md`)).toBe(String.raw`D:\docs\guide`);
    expect(folderOf(String.raw`\\?\D:\docs\a.md`)).toBe(String.raw`D:\docs`);
    expect(folderOf('a.md')).toBe('');
  });
});

describe('inline editing', () => {
  it('offers the editor for plain-text, Markdown, and code/data documents', () => {
    expect(isEditableFile(withKind('text'))).toBe(true);
    expect(isEditableFile(withKind('markdown'))).toBe(true);
    expect(isEditableFile(withKind('code'))).toBe(true);
    expect(isEditableFile(withKind('pdf'))).toBe(false);
    expect(isEditableFile(withKind('docx'))).toBe(false);
    expect(isEditableFile(withKind('xml'))).toBe(false);
  });

  it('creates an in-memory text file with the Notepad name', () => {
    const file = newTextFile();
    expect(file.name).toBe(NEW_TEXT_FILE_NAME);
    expect(file.ext).toBe('txt');
    expect(file.kind).toBe('text');
    expect(file.size).toBe(0);
    expect(isNewFile(file)).toBe(true);
    expect(file.key).toHaveLength(36);
    expect(isNewFile({ ...file, path: String.raw`D:\docs\a.txt` })).toBe(false);
  });
});
