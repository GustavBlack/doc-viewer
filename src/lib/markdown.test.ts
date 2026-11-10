import { describe, expect, it } from 'vitest';

import { classifyLink, resolveSibling } from './links';
import { createSlugger, renderMarkdown, splitFrontMatter, stripMdx, upgradeAlerts } from './markdown';

describe('splitFrontMatter', () => {
  it('reads YAML front matter with LF and CRLF', () => {
    for (const newline of ['\n', '\r\n']) {
      const source = ['---', 'title: Sample', 'author: "Test"', '---', '# Heading'].join(newline);
      const { frontMatter, body } = splitFrontMatter(source);
      expect(frontMatter?.entries).toEqual([
        ['title', 'Sample'],
        ['author', 'Test'],
      ]);
      expect(body.trim()).toBe('# Heading');
    }
  });

  it('reads TOML fences and a BOM', () => {
    const { frontMatter } = splitFrontMatter('\uFEFF+++\ntitle = "T"\n+++\nbody');
    expect(frontMatter?.entries).toEqual([['title', 'T']]);
  });

  it('ignores leading horizontal rules and missing fences', () => {
    expect(splitFrontMatter('---\n\n---\ntext').frontMatter).toBeNull();
    expect(splitFrontMatter('---\ntitle: x\nno closing fence').frontMatter).toBeNull();
  });
});

describe('renderMarkdown', () => {
  it('renders front matter as properties instead of a heading', () => {
    const { html } = renderMarkdown('---\ntitle: Doc\n---\n\n# Real heading\n');
    expect(html).toContain('md-frontmatter');
    expect(html).not.toMatch(/<h2[^>]*>title/);
  });

  it('emits math placeholders and leaves prices alone', () => {
    const { html } = renderMarkdown('Energy $E = mc^2$ costs $5 and $10.\n\n$$\nx^2\n$$\n');
    expect(html).toContain('data-tex="E = mc^2"');
    expect(html).toContain('math-block');
    expect(html).toContain('$5 and $10');
  });

  it('renders footnotes', () => {
    const { html } = renderMarkdown('Text[^1].\n\n[^1]: The note.\n');
    expect(html).toContain('The note.');
    expect(html).not.toContain('[^1]');
  });
});

describe('stripMdx', () => {
  it('drops top-level import and export lines', () => {
    expect(stripMdx("import X from 'x'\n# Title\nexport const a = 1").trim()).toBe('# Title');
  });
});

describe('createSlugger', () => {
  it('matches GitHub-style ids and de-duplicates', () => {
    const slug = createSlugger();
    expect(slug('Installation')).toBe('installation');
    expect(slug('What’s new?')).toBe('whats-new');
    expect(slug('Installation')).toBe('installation-1');
    expect(slug('Über Größe')).toBe('über-größe');
  });
});

describe('upgradeAlerts', () => {
  it('turns [!NOTE] block quotes into alerts', () => {
    const host = document.createElement('div');
    host.innerHTML = '<blockquote><p>[!NOTE]\nRead this.</p></blockquote>';
    upgradeAlerts(host);
    const quote = host.querySelector('blockquote')!;
    expect(quote.classList.contains('md-alert-note')).toBe(true);
    expect(quote.querySelector('.md-alert-title')?.textContent).toBe('Note');
    expect(quote.textContent).not.toContain('[!NOTE]');
  });
});

describe('classifyLink', () => {
  const doc = 'D:\\docs\\guide\\readme.md';

  it('classifies anchors, web links, and documents', () => {
    expect(classifyLink('#installation', doc)).toEqual({ kind: 'anchor', id: 'installation' });
    expect(classifyLink('https://example.com', doc)).toEqual({ kind: 'external', url: 'https://example.com' });
    expect(classifyLink('./other.md#part', doc)).toEqual({
      kind: 'document',
      path: 'D:\\docs\\guide\\other.md',
      hash: 'part',
    });
    expect(classifyLink('../My%20File.md?x=1', doc)).toEqual({
      kind: 'document',
      path: 'D:\\docs\\My File.md',
      hash: null,
    });
  });

  it('refuses other schemes', () => {
    expect(classifyLink('javascript:alert(1)', doc).kind).toBe('unsupported');
    expect(classifyLink('file:///C:/x.md', doc).kind).toBe('unsupported');
  });
});

describe('resolveSibling', () => {
  it('does not climb above the drive or share root', () => {
    expect(resolveSibling('C:\\a\\b.md', '../../../x.md')).toBe('C:\\x.md');
    expect(resolveSibling('\\\\server\\share\\a\\b.md', '../../../x.md')).toBe('\\\\server\\share\\x.md');
    expect(resolveSibling('C:\\a\\b.md', 'E:/other/y.md')).toBe('E:\\other\\y.md');
  });
});
