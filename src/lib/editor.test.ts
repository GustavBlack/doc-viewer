import { describe, expect, it } from 'vitest';

import {
  applyLineEnding,
  detectLineEnding,
  isDirtyText,
  NEW_FILE_LINE_ENDING,
  normalizeToLf,
} from './editor';

describe('line endings', () => {
  it('detects the dominant line ending', () => {
    expect(detectLineEnding('a\r\nb\r\n')).toBe('\r\n');
    expect(detectLineEnding('a\nb\n')).toBe('\n');
    expect(detectLineEnding('a\rb\r')).toBe('\r');
    expect(detectLineEnding('a\r\nb\nc\n')).toBe('\n');
    expect(detectLineEnding('single line')).toBe('\n');
    expect(NEW_FILE_LINE_ENDING).toBe('\r\n');
  });

  it('normalizes CRLF and CR to LF for the textarea', () => {
    expect(normalizeToLf('a\r\nb\rc\nd')).toBe('a\nb\nc\nd');
    expect(normalizeToLf('no breaks')).toBe('no breaks');
  });

  it('restores line endings without adding a trailing newline', () => {
    expect(applyLineEnding('a\nb\n', '\r\n')).toBe('a\r\nb\r\n');
    expect(applyLineEnding('a\nb', '\r\n')).toBe('a\r\nb');
    expect(applyLineEnding('a\r\nb\r\n', '\n')).toBe('a\nb\n');
    expect(applyLineEnding('a\rb', '\r')).toBe('a\rb');
  });

  it('compares text with its baseline', () => {
    expect(isDirtyText('same', 'same')).toBe(false);
    expect(isDirtyText('changed', 'same')).toBe(true);
    expect(isDirtyText('', '')).toBe(false);
  });
});
