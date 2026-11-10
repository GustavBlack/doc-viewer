import { Marked, type MarkedExtension, type Tokens } from 'marked';
import markedFootnote from 'marked-footnote';

import { escapeHtml } from './utils';

/* ---------------------------------------------------------------------------
   Front matter (C1)
   ------------------------------------------------------------------------- */

const FRONT_MATTER = /^\uFEFF?(---|\+\+\+)[ \t]*\r?\n([\s\S]*?)\r?\n\1[ \t]*(?:\r?\n|$)/;

export interface FrontMatter {
  raw: string;
  entries: Array<[key: string, value: string]>;
}

export function splitFrontMatter(source: string): { frontMatter: FrontMatter | null; body: string } {
  const match = FRONT_MATTER.exec(source);
  if (!match) return { frontMatter: null, body: source };

  const raw = match[2];
  const entries: Array<[string, string]> = [];
  for (const line of raw.split(/\r?\n/)) {
    const pair = /^([A-Za-z0-9_.-]+)\s*[:=]\s*(.*)$/.exec(line);
    if (pair) entries.push([pair[1], pair[2].trim().replace(/^["']|["']$/g, '')]);
  }

  // Two horizontal rules at the top of a document are not front matter.
  if (entries.length === 0) return { frontMatter: null, body: source };
  return { frontMatter: { raw, entries }, body: source.slice(match[0].length) };
}

function frontMatterHtml(frontMatter: FrontMatter): string {
  const rows = frontMatter.entries
    .map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd>`)
    .join('');
  return `<details class="md-frontmatter" data-dv-skip><summary>Document properties</summary><dl>${rows}</dl></details>`;
}

export function frontMatterValue(frontMatter: FrontMatter | null, key: string): string | null {
  return frontMatter?.entries.find(([name]) => name.toLowerCase() === key)?.[1] ?? null;
}

/* ---------------------------------------------------------------------------
   Heading ids that match what authors write (U5, C3)
   ------------------------------------------------------------------------- */

export function createSlugger(): (text: string) => string {
  const seen = new Map<string, number>();
  return (text) => {
    const base = text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
}

/* ---------------------------------------------------------------------------
   Math (C3): placeholders now, KaTeX after sanitizing
   ------------------------------------------------------------------------- */

interface MathToken extends Tokens.Generic {
  tex: string;
}

const mathExtension: MarkedExtension = {
  extensions: [
    {
      name: 'mathBlock',
      level: 'block',
      start: (src: string) => {
        const index = src.indexOf('$$');
        return index < 0 ? undefined : index;
      },
      tokenizer(src: string) {
        const match = /^\$\$[ \t]*\n?([\s\S]+?)\n?[ \t]*\$\$[ \t]*(?:\n|$)/.exec(src);
        if (match) return { type: 'mathBlock', raw: match[0], tex: match[1].trim() } as MathToken;
        return undefined;
      },
      renderer: (token) =>
        `<div class="math math-block" data-tex="${escapeHtml((token as MathToken).tex)}"></div>\n`,
    },
    {
      name: 'mathInline',
      level: 'inline',
      start: (src: string) => {
        const index = src.indexOf('$');
        return index < 0 ? undefined : index;
      },
      tokenizer(src: string) {
        const match = /^\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/.exec(src);
        if (match) return { type: 'mathInline', raw: match[0], tex: match[1] } as MathToken;
        return undefined;
      },
      renderer: (token) =>
        `<span class="math math-inline" data-tex="${escapeHtml((token as MathToken).tex)}"></span>`,
    },
  ],
};

const markdown = new Marked({ gfm: true, breaks: false, async: false });
markdown.use(markedFootnote({ description: 'Footnotes', refMarkers: true }));
markdown.use(mathExtension);

/** Remove MDX import/export lines so they do not render as paragraphs. */
export function stripMdx(source: string): string {
  return source.replace(/^(?:import|export)\s[^\n]*$/gm, '');
}

export interface RenderedMarkdown {
  html: string;
  frontMatter: FrontMatter | null;
  body: string;
}

/** Markdown to unsanitized HTML. Callers sanitize before inserting. */
export function renderMarkdown(source: string, options: { mdx?: boolean } = {}): RenderedMarkdown {
  const { frontMatter, body } = splitFrontMatter(source);
  const text = options.mdx ? stripMdx(body) : body;
  const html = markdown.parse(text) as string;
  return {
    html: (frontMatter ? frontMatterHtml(frontMatter) : '') + html,
    frontMatter,
    body: text,
  };
}

/* ---------------------------------------------------------------------------
   GitHub alerts (C3)
   ------------------------------------------------------------------------- */

const ALERT = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i;

export function upgradeAlerts(root: HTMLElement): void {
  for (const quote of Array.from(root.querySelectorAll('blockquote'))) {
    const first = quote.firstElementChild;
    const lead = first?.firstChild;
    if (!first || first.tagName !== 'P' || lead?.nodeType !== Node.TEXT_NODE) continue;

    const match = ALERT.exec(lead.textContent ?? '');
    if (!match) continue;

    const kind = match[1].toLowerCase();
    lead.textContent = (lead.textContent ?? '').replace(ALERT, '');
    quote.classList.add('md-alert', `md-alert-${kind}`);

    const title = document.createElement('p');
    title.className = 'md-alert-title';
    title.textContent = kind.charAt(0).toUpperCase() + kind.slice(1);
    quote.prepend(title);
  }
}
