import { describe, expect, it } from 'vitest';

import {
  extensionLabel,
  extensionOf,
  formatBytes,
  formatDateForFilename,
  formatNumber,
  formatRelativeTime,
  groupForKind,
  isSupportedExtension,
  kindForExtension,
  kindForName,
  readingMinutes,
  webFileKey,
  wordCount,
} from './files';

describe('extension mapping', () => {
  it('maps common formats case-insensitively', () => {
    expect(kindForName('README.MD')).toBe('markdown');
    expect(kindForName('notes.markdown')).toBe('markdown');
    expect(kindForName('report.docx')).toBe('docx');
    expect(kindForName('book.xlsx')).toBe('spreadsheet');
    expect(kindForName('legacy.xls')).toBe('spreadsheet');
    expect(kindForName('data.ods')).toBe('spreadsheet');
    expect(kindForName('table.csv')).toBe('spreadsheet');
    expect(kindForName('paper.pdf')).toBe('pdf');
    expect(kindForName('feed.xml')).toBe('xml');
    expect(kindForName('icon.svg')).toBe('xml');
    expect(kindForName('page.html')).toBe('html');
    expect(kindForName('notes.txt')).toBe('text');
    expect(kindForName('script.ts')).toBe('code');
    expect(kindForName('config.json')).toBe('code');
  });

  it('returns null for unknown or missing extensions', () => {
    expect(kindForName('archive.zip')).toBeNull();
    expect(kindForName('README')).toBeNull();
    expect(kindForExtension('')).toBeNull();
    expect(kindForExtension('EXE')).toBeNull();
  });

  it('extracts extensions safely', () => {
    expect(extensionOf('a.b.c')).toBe('c');
    expect(extensionOf('.gitignore')).toBe('gitignore');
    expect(extensionOf('trailing.')).toBe('');
    expect(extensionOf('none')).toBe('');
  });

  it('reports supported extensions and labels', () => {
    expect(isSupportedExtension('md')).toBe(true);
    expect(isSupportedExtension('exe')).toBe(false);
    expect(extensionLabel('pdf')).toBe('PDF');
    expect(extensionLabel('')).toBe('FILE');
    expect(groupForKind('markdown')).toBe('markdown');
  });
});

describe('formatting', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-10)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatBytes(1536)).toBe('1.50 KB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10.0 MB');
  });

  it('formats numbers and relative times', () => {
    expect(formatNumber(1234567)).toBe('1,234,567');
    expect(formatRelativeTime(0)).toBe('Unknown');
    expect(formatRelativeTime(Date.now() - 30_000)).toBe('Just now');
    expect(formatRelativeTime(Date.now() - 5 * 60_000)).toBe('5 min ago');
    expect(formatRelativeTime(Date.now() - 3 * 60 * 60_000)).toBe('3 hr ago');
  });

  it('formats a date for filenames', () => {
    expect(formatDateForFilename(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('reading metrics', () => {
  it('counts words with punctuation and apostrophes', () => {
    expect(wordCount('')).toBe(0);
    expect(wordCount('Hello, world!')).toBe(2);
    expect(wordCount("It's a well-written sentence.")).toBe(4);
    expect(wordCount('多字节 文本')).toBe(2);
  });

  it('rounds reading time up to at least one minute', () => {
    expect(readingMinutes(0)).toBe(1);
    expect(readingMinutes(230)).toBe(1);
    expect(readingMinutes(460)).toBe(2);
    expect(readingMinutes(1000)).toBe(4);
  });
});

describe('web file keys', () => {
  it('is deterministic, 32 characters, and hexadecimal', () => {
    const first = webFileKey('Notes.md', 1024, 1700000000000);
    const second = webFileKey('notes.md', 1024, 1700000000000);
    expect(first).toBe(second);
    expect(first).toHaveLength(32);
    expect(first).toMatch(/^[0-9a-f]+$/);
    expect(webFileKey('Notes.md', 2048, 1700000000000)).not.toBe(first);
  });
});
