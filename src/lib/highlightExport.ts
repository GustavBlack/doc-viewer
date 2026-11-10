import { displayPath } from './files';
import type { Highlight } from './types';

/** Highlights and notes as a Markdown document (U8). */
export function highlightsToMarkdown(fileName: string, path: string, highlights: Highlight[], now = new Date()): string {
  const ordered = [...highlights].sort((left, right) => (left.page ?? 0) - (right.page ?? 0) || left.createdAt - right.createdAt);
  const lines = [`# Highlights — ${fileName}`, '', `Source: ${displayPath(path)}`, `Exported: ${now.toISOString().slice(0, 10)}`, ''];
  for (const highlight of ordered) {
    lines.push(...highlight.quote.split(/\r?\n/).map((line) => `> ${line}`));
    lines.push('');
    const meta = [highlight.color, highlight.page ? `page ${highlight.page}` : null].filter(Boolean).join(' · ');
    if (highlight.note) lines.push(`Note: ${highlight.note} · ${meta}`);
    else lines.push(`_${meta}_`);
    lines.push('');
  }
  return lines.join('\n');
}
