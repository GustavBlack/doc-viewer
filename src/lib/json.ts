/** JSON helpers for the tree viewer (C5). */

/** Remove // and /* *\/ comments and trailing commas, outside strings. */
export function stripJsonComments(source: string): string {
  let result = '';
  let inString = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    const next = source[index + 1];
    if (inString) {
      result += character;
      if (character === '\\') {
        result += next ?? '';
        index += 1;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }
    if (character === '"') {
      inString = true;
      result += character;
    } else if (character === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') index += 1;
      result += '\n';
    } else if (character === '/' && next === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) index += 1;
      index += 1;
    } else {
      result += character;
    }
  }
  return result.replace(/,(\s*[}\]])/g, '$1');
}

export interface ParsedJson {
  value: unknown;
  error: string | null;
}

/** Parse JSON, JSONC, and JSON Lines. */
export function parseJsonDocument(text: string, ext: string): ParsedJson {
  const source = text.replace(/^\uFEFF/, '');
  try {
    if (ext === 'jsonl' || ext === 'ndjson') {
      const value = source
        .split(/\r?\n/)
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line) as unknown);
      return { value, error: null };
    }
    const cleaned = ext === 'jsonc' || ext === 'json5' ? stripJsonComments(source) : source;
    return { value: JSON.parse(cleaned) as unknown, error: null };
  } catch (error) {
    return { value: null, error: error instanceof Error ? error.message : String(error) };
  }
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** JSONPath-like address: $.items[3].name */
export function childPath(parent: string, key: string | number): string {
  if (typeof key === 'number') return `${parent}[${key}]`;
  return IDENTIFIER.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`;
}

export function jsonType(value: unknown): 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null' {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value as 'object' | 'string' | 'number' | 'boolean';
}

/** True when a file is one long line that should be pretty-printed in source view. */
export function isMinified(text: string): boolean {
  return text.length > 400 && !text.slice(0, 4000).includes('\n');
}
