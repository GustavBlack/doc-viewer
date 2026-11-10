import { renderMarkdown } from './markdown';
import { escapeHtml } from './utils';

/** Jupyter notebook to HTML (C16). The result is sanitized by the caller. */

type Source = string | string[] | undefined;

interface NotebookOutput {
  output_type: string;
  text?: Source;
  name?: string;
  data?: Record<string, Source>;
  ename?: string;
  evalue?: string;
  traceback?: string[];
}

interface NotebookCell {
  cell_type: 'markdown' | 'code' | 'raw';
  source: Source;
  execution_count?: number | null;
  outputs?: NotebookOutput[];
}

interface Notebook {
  cells?: NotebookCell[];
  metadata?: {
    kernelspec?: { language?: string; display_name?: string };
    language_info?: { name?: string };
  };
}

function join(source: Source): string {
  return Array.isArray(source) ? source.join('') : (source ?? '');
}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

export function stripAnsi(text: string): string {
  return text.replace(ANSI, '');
}

function renderOutput(output: NotebookOutput): string {
  if (output.output_type === 'stream') {
    const kind = output.name === 'stderr' ? ' nb-stderr' : '';
    return `<pre class="nb-output${kind}">${escapeHtml(stripAnsi(join(output.text)))}</pre>`;
  }
  if (output.output_type === 'error') {
    const trace = stripAnsi((output.traceback ?? []).join('\n')) || `${output.ename}: ${output.evalue}`;
    return `<pre class="nb-output nb-error">${escapeHtml(trace)}</pre>`;
  }
  const data = output.data ?? {};
  for (const type of ['image/png', 'image/jpeg', 'image/gif']) {
    if (data[type]) return `<img class="nb-image" alt="Cell output" src="data:${type};base64,${join(data[type]).replace(/\s/g, '')}">`;
  }
  if (data['image/svg+xml']) {
    const svg = btoa(unescape(encodeURIComponent(join(data['image/svg+xml']))));
    return `<img class="nb-image" alt="Cell output" src="data:image/svg+xml;base64,${svg}">`;
  }
  if (data['text/html']) return `<div class="nb-html">${join(data['text/html'])}</div>`;
  if (data['text/markdown']) return `<div class="nb-html">${renderMarkdown(join(data['text/markdown'])).html}</div>`;
  if (data['text/plain']) return `<pre class="nb-output">${escapeHtml(stripAnsi(join(data['text/plain'])))}</pre>`;
  return '';
}

export function notebookToHtml(text: string): { html: string; language: string; cells: number } {
  const notebook = JSON.parse(text) as Notebook;
  const language = notebook.metadata?.language_info?.name ?? notebook.metadata?.kernelspec?.language ?? 'python';
  const cells = notebook.cells ?? [];
  const parts = cells.map((cell) => {
    const source = join(cell.source);
    if (cell.cell_type === 'markdown') return `<section class="nb-cell nb-markdown">${renderMarkdown(source).html}</section>`;
    if (cell.cell_type === 'raw') return `<section class="nb-cell nb-raw"><pre>${escapeHtml(source)}</pre></section>`;
    const count = cell.execution_count ?? ' ';
    const outputs = (cell.outputs ?? []).map(renderOutput).join('');
    return `<section class="nb-cell nb-code"><div class="nb-prompt" data-dv-skip>In [${count}]</div><pre><code class="language-${escapeHtml(language)}">${escapeHtml(source)}</code></pre>${outputs ? `<div class="nb-outputs">${outputs}</div>` : ''}</section>`;
  });
  return { html: parts.join('\n'), language, cells: cells.length };
}
