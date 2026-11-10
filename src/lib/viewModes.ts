import type { DocFile } from './types';

/** Alternative presentations of one document (C15). The first is the default. */
export interface ViewMode {
  id: string;
  label: string;
}

const LABELS: Record<string, string> = {
  reading: 'Reading',
  source: 'Source',
  reader: 'Reader',
  original: 'Original',
  tree: 'Tree',
  image: 'Image',
  table: 'Table',
  text: 'Text',
  layout: 'Layout',
};

const mode = (id: string): ViewMode => ({ id, label: LABELS[id] ?? id });

export function viewModesFor(file: DocFile): ViewMode[] {
  const ext = file.ext.toLowerCase();
  if (ext === 'svg') return [mode('image'), mode('tree'), mode('source')];
  switch (file.kind) {
    case 'markdown':
      return [mode('reading'), mode('source')];
    case 'html':
      return [mode('reader'), mode('original'), mode('source')];
    case 'xml':
      return [mode('tree'), mode('source')];
    case 'spreadsheet':
      return ext === 'csv' || ext === 'tsv' ? [mode('table'), mode('text')] : [];
    case 'docx':
      return [mode('reading'), mode('layout')];
    case 'notebook':
      return [mode('reading'), mode('source')];
    case 'code':
      return ['json', 'jsonl', 'ndjson', 'geojson', 'webmanifest', 'jsonc', 'json5'].includes(ext)
        ? [mode('tree'), mode('source')]
        : [];
    default:
      return [];
  }
}

export function activeViewMode(file: DocFile, requested: string | null): string | null {
  const modes = viewModesFor(file);
  if (modes.length === 0) return null;
  return modes.some((item) => item.id === requested) ? requested : modes[0].id;
}

/** True when the document should be shown through the plain source viewer. */
export function isSourceMode(mode: string | null): boolean {
  return mode === 'source' || mode === 'text';
}
