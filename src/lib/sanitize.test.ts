import { describe, expect, it } from 'vitest';

import { sanitizeDocumentHtml } from './sanitize';

function render(html: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = sanitizeDocumentHtml(html);
  return host;
}

describe('sanitizeDocumentHtml', () => {
  it('drops positioning and colour but keeps structural styles', () => {
    const host = render(
      '<h1 style="position:fixed;z-index:99999;color:red;text-align:right">Title</h1>',
    );
    const style = host.querySelector('h1')!.getAttribute('style') ?? '';
    expect(style).not.toMatch(/position|z-index|color/);
    expect(style).toMatch(/text-align: right/);
  });

  it('removes forms and text inputs but keeps disabled checkboxes', () => {
    const host = render(
      '<form><input name="q"><button>Go</button></form><ul><li><input type="checkbox" checked> Done</li></ul>',
    );
    expect(host.querySelector('form')).toBeNull();
    expect(host.querySelector('button')).toBeNull();
    expect(host.querySelector('input[name="q"]')).toBeNull();
    const box = host.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(box).not.toBeNull();
    expect(box!.hasAttribute('disabled')).toBe(true);
  });

  it('defers image sources', () => {
    const host = render('<img src="./images/a.png" alt="a"><img src="data:image/png;base64,AA" alt="b">');
    const [first, second] = Array.from(host.querySelectorAll('img'));
    expect(first.getAttribute('src')).toBeNull();
    expect(first.dataset.src).toBe('./images/a.png');
    expect(second.getAttribute('src')).toMatch(/^data:/);
  });

  it('neutralizes scripts, handlers, and javascript links', () => {
    const host = render('<a href="javascript:alert(1)">x</a><img src="x" onerror="alert(1)"><script>1</script>');
    expect(host.querySelector('script')).toBeNull();
    expect(host.querySelector('a')!.getAttribute('href')).toBeNull();
    expect(host.querySelector('img')!.hasAttribute('onerror')).toBe(false);
  });

  it('removes style blocks and link targets', () => {
    const host = render('<style>.x{}</style><a href="https://example.com" target="_blank">x</a>');
    expect(host.querySelector('style')).toBeNull();
    expect(host.querySelector('a')!.hasAttribute('target')).toBe(false);
  });
});
