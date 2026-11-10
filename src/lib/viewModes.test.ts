import { describe, expect, it } from 'vitest';

import type { DocFile } from './types';
import { activeViewMode, isSourceMode, viewModesFor } from './viewModes';

function file(name: string, kind: DocFile['kind']): DocFile {
  const ext = name.split('.').pop() ?? '';
  return { path: name, name, ext, size: 1, modified: 1, key: 'k', kind };
}

describe('viewModesFor', () => {
  it('offers modes per format', () => {
    expect(viewModesFor(file('a.md', 'markdown')).map((m) => m.id)).toEqual(['reading', 'source']);
    expect(viewModesFor(file('a.svg', 'xml')).map((m) => m.id)).toEqual(['image', 'tree', 'source']);
    expect(viewModesFor(file('a.csv', 'spreadsheet')).map((m) => m.id)).toEqual(['table', 'text']);
    expect(viewModesFor(file('a.xlsx', 'spreadsheet'))).toEqual([]);
    expect(viewModesFor(file('a.json', 'code')).map((m) => m.id)).toEqual(['tree', 'source']);
    expect(viewModesFor(file('a.ts', 'code'))).toEqual([]);
  });

  it('falls back to the first mode', () => {
    expect(activeViewMode(file('a.md', 'markdown'), null)).toBe('reading');
    expect(activeViewMode(file('a.md', 'markdown'), 'source')).toBe('source');
    expect(activeViewMode(file('a.md', 'markdown'), 'bogus')).toBe('reading');
    expect(activeViewMode(file('a.ts', 'code'), 'source')).toBeNull();
    expect(isSourceMode('text')).toBe(true);
  });
});
