/// <reference lib="webworker" />
import { ensureLanguage, highlightCode, splitHighlightedLines } from '../lib/highlight';

/**
 * Syntax highlighting for large files, off the main thread (P3). Results come
 * back in batches of lines so the visible part colours in quickly.
 */
interface Request {
  id: number;
  language: string;
  text: string;
}

const BATCH = 2000;

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id, language, text } = event.data;
  try {
    if (!(await ensureLanguage(language))) {
      self.postMessage({ id, done: true, failed: true });
      return;
    }
    const lines = splitHighlightedLines(highlightCode(text, language));
    for (let start = 0; start < lines.length; start += BATCH) {
      self.postMessage({ id, start, lines: lines.slice(start, start + BATCH) });
    }
    self.postMessage({ id, done: true });
  } catch {
    self.postMessage({ id, done: true, failed: true });
  }
};
