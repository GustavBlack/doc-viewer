/** Line helpers for the text and code viewer. */

export function buildLineStarts(text: string): Uint32Array {
  let count = 1;
  for (let index = 0; index < text.length; index += 1) if (text.charCodeAt(index) === 10) count += 1;
  const starts = new Uint32Array(count);
  let line = 1;
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) starts[line++] = index + 1;
  }
  return starts;
}

/** Line index containing a character offset (binary search). */
export function lineAtOffset(starts: Uint32Array, offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return low;
}

export function lineText(text: string, starts: Uint32Array, line: number): string {
  const start = starts[line] ?? text.length;
  const next = line + 1 < starts.length ? starts[line + 1] - 1 : text.length;
  const end = next > start && text.charCodeAt(next - 1) === 13 ? next - 1 : next;
  return text.slice(start, Math.max(start, end));
}

export type LogLevel = 'error' | 'warn' | 'info' | 'debug' | null;

const LEVELS: Array<[RegExp, LogLevel]> = [
  [/\b(ERROR|ERR|FATAL|CRITICAL|SEVERE|PANIC)\b/, 'error'],
  [/\b(WARN|WARNING)\b/, 'warn'],
  [/\b(INFO|NOTICE)\b/, 'info'],
  [/\b(DEBUG|TRACE|VERBOSE)\b/, 'debug'],
];

/** Log level of a line, from the first level word in its first 120 characters. */
export function logLevel(line: string): LogLevel {
  const head = line.slice(0, 120);
  for (const [pattern, level] of LEVELS) if (pattern.test(head)) return level;
  return null;
}

export function longestLineLength(text: string, starts: Uint32Array): number {
  let longest = 0;
  for (let line = 0; line < starts.length; line += 1) {
    const end = line + 1 < starts.length ? starts[line + 1] : text.length;
    longest = Math.max(longest, end - starts[line]);
  }
  return longest;
}
