/** Line-ending and dirty-state helpers for the inline text editor. */

export type LineEnding = '\r\n' | '\n' | '\r';

/** New files follow the Windows convention. */
export const NEW_FILE_LINE_ENDING: LineEnding = '\r\n';

/**
 * Pick the line ending a file already uses, so saving does not rewrite every
 * line. A file with no line breaks keeps LF.
 */
export function detectLineEnding(text: string): LineEnding {
  let crlf = 0;
  let lf = 0;
  let cr = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 13) {
      if (text.charCodeAt(index + 1) === 10) {
        crlf += 1;
        index += 1;
      } else {
        cr += 1;
      }
    } else if (code === 10) {
      lf += 1;
    }
  }
  if (crlf === 0 && lf === 0 && cr === 0) return '\n';
  if (crlf >= lf && crlf >= cr) return '\r\n';
  if (cr > lf) return '\r';
  return '\n';
}

/** A textarea works in LF; the file keeps its own line endings on save. */
export function normalizeToLf(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/** Put the file's line endings back without adding or removing a final one. */
export function applyLineEnding(text: string, ending: LineEnding): string {
  return normalizeToLf(text).replace(/\n/g, ending);
}

/** Dirty when the text differs from the last loaded or saved version. */
export function isDirtyText(current: string, baseline: string): boolean {
  return current !== baseline;
}
