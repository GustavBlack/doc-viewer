import { describe, expect, it } from 'vitest';

import { buildLineStarts, lineAtOffset, lineText, logLevel, longestLineLength } from './textLines';

describe('line index', () => {
  const text = 'first\r\nsecond\n\nfourth';
  const starts = buildLineStarts(text);

  it('records the start of every line', () => {
    expect(Array.from(starts)).toEqual([0, 7, 14, 15]);
  });

  it('finds the line for an offset', () => {
    expect(lineAtOffset(starts, 0)).toBe(0);
    expect(lineAtOffset(starts, 8)).toBe(1);
    expect(lineAtOffset(starts, 14)).toBe(2);
    expect(lineAtOffset(starts, 100)).toBe(3);
  });

  it('returns line text without line endings', () => {
    expect(lineText(text, starts, 0)).toBe('first');
    expect(lineText(text, starts, 2)).toBe('');
    expect(lineText(text, starts, 3)).toBe('fourth');
  });

  it('measures the longest line', () => {
    expect(longestLineLength(text, starts)).toBe(7);
  });
});

describe('logLevel', () => {
  it('classifies common log formats', () => {
    expect(logLevel('2026-01-01 ERROR something broke')).toBe('error');
    expect(logLevel('[WARN] careful')).toBe('warn');
    expect(logLevel('INFO started')).toBe('info');
    expect(logLevel('trace: nothing')).toBeNull();
    expect(logLevel('DEBUG x')).toBe('debug');
  });
});
