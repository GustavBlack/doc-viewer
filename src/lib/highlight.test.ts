import { describe, expect, it } from 'vitest';

import { ensureLanguage, highlightCode, languageForFile, resolveLanguage, splitHighlightedLines } from './highlight';

describe('resolveLanguage', () => {
  it('resolves aliases and rejects unknown names', () => {
    expect(resolveLanguage('js')).toBe('javascript');
    expect(resolveLanguage('TSX')).toBe('typescript');
    expect(resolveLanguage('html')).toBe('xml');
    expect(resolveLanguage('klingon')).toBeNull();
    expect(resolveLanguage(null)).toBeNull();
  });

  it('maps file extensions through the format registry', () => {
    expect(languageForFile('rs')).toBe('rust');
    expect(languageForFile('', 'Dockerfile')).toBe('dockerfile');
    expect(languageForFile('zzz')).toBeNull();
  });
});

describe('highlightCode', () => {
  it('loads a grammar on demand and produces markup', async () => {
    expect(await ensureLanguage('javascript')).toBe(true);
    expect(highlightCode('const a = 1;', 'javascript')).toContain('hljs-keyword');
  });
});

describe('splitHighlightedLines', () => {
  it('closes and reopens spans across newlines', () => {
    const lines = splitHighlightedLines('<span class="c">/* a\nb */</span>\nx');
    expect(lines).toEqual(['<span class="c">/* a</span>', '<span class="c">b */</span>', 'x']);
  });
});
