import { describe, expect, it } from 'vitest';

import { childPath, isMinified, jsonType, parseJsonDocument, stripJsonComments } from './json';

describe('stripJsonComments', () => {
  it('removes comments and trailing commas but not string contents', () => {
    const source = '{\n  // note\n  "url": "http://x//y", /* block */ "a": [1, 2,],\n}';
    expect(JSON.parse(stripJsonComments(source))).toEqual({ url: 'http://x//y', a: [1, 2] });
  });
});

describe('parseJsonDocument', () => {
  it('parses JSON Lines into an array', () => {
    expect(parseJsonDocument('{"a":1}\n\n{"a":2}\n', 'jsonl').value).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it('reports errors instead of throwing', () => {
    const result = parseJsonDocument('{"a":', 'json');
    expect(result.value).toBeNull();
    expect(result.error).toBeTruthy();
  });
});

describe('json helpers', () => {
  it('builds readable paths', () => {
    expect(childPath('$', 'items')).toBe('$.items');
    expect(childPath('$.items', 3)).toBe('$.items[3]');
    expect(childPath('$', 'a b')).toBe('$["a b"]');
  });

  it('names types and detects minified files', () => {
    expect(jsonType([])).toBe('array');
    expect(jsonType(null)).toBe('null');
    expect(isMinified(`{"a":"${'x'.repeat(500)}"}`)).toBe(true);
    expect(isMinified('{\n}')).toBe(false);
  });
});
