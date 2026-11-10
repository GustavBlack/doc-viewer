import { describe, expect, it } from 'vitest';

import { notebookToHtml, stripAnsi } from './notebook';

const NOTEBOOK = JSON.stringify({
  metadata: { language_info: { name: 'python' } },
  cells: [
    { cell_type: 'markdown', source: ['# Title\n', 'Some *text*.'] },
    {
      cell_type: 'code',
      execution_count: 3,
      source: 'print("hi")',
      outputs: [
        { output_type: 'stream', name: 'stdout', text: ['hi\n'] },
        { output_type: 'display_data', data: { 'image/png': 'iVBORw0KGgo=' } },
        { output_type: 'error', ename: 'ValueError', evalue: 'bad', traceback: ['\u001b[31mValueError\u001b[0m: bad'] },
      ],
    },
  ],
});

describe('notebookToHtml', () => {
  it('renders markdown, code, and outputs', () => {
    const { html, language, cells } = notebookToHtml(NOTEBOOK);
    expect(cells).toBe(2);
    expect(language).toBe('python');
    expect(html).toContain('<h1');
    expect(html).toContain('language-python');
    expect(html).toContain('In [3]');
    expect(html).toContain('data:image/png;base64,iVBORw0KGgo=');
    expect(html).toContain('ValueError: bad');
    expect(html).not.toContain('\u001b');
  });

  it('strips ANSI colour codes', () => {
    expect(stripAnsi('\u001b[1;32mok\u001b[0m')).toBe('ok');
  });
});
