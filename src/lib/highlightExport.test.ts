import { describe, expect, it } from 'vitest';

import { highlightsToMarkdown } from './highlightExport';
import type { Highlight } from './types';

const base: Highlight = { id: '1', color: 'amber', quote: 'First line\nsecond', prefix: '', suffix: '', createdAt: 2 };

describe('highlightsToMarkdown', () => {
  it('quotes each highlight with its note and page, ordered by page', () => {
    const markdown = highlightsToMarkdown(
      'report.pdf',
      '\\\\?\\D:\\docs\\report.pdf',
      [
        { ...base, id: '2', quote: 'Later', page: 9, createdAt: 1 },
        { ...base, page: 2, note: 'Important' },
      ],
      new Date('2026-11-10T00:00:00Z'),
    );
    expect(markdown).toContain('# Highlights — report.pdf');
    expect(markdown).toContain('Source: D:\\docs\\report.pdf');
    expect(markdown).toContain('> First line\n> second');
    expect(markdown).toContain('Note: Important · amber · page 2');
    expect(markdown.indexOf('First line')).toBeLessThan(markdown.indexOf('Later'));
  });
});
