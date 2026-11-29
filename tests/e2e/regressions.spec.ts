import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { openBuffer, openFixture } from './helpers';

/** Move the pointer into the top-right reveal zone and open the editor. */
async function openEditor(page: Page): Promise<void> {
  const pane = page.locator('.pane').first();
  const box = await pane.boundingBox();
  if (!box) throw new Error('No pane is open.');
  await page.mouse.move(box.x + box.width - 20, box.y + 20);
  await page.getByRole('button', { name: 'Edit document' }).click();
  await expect(page.locator('.text-editor-area')).toBeVisible();
}

/** One test per defect fixed in 0.2.0, so none of them can come back (O8). */
test.describe('0.2.0 regressions', () => {
  test('D1: paragraphs have spacing', async ({ page }) => {
    await openBuffer(page, 'p.md', '# Title\n\nFirst paragraph.\n\nSecond paragraph.\n', 'text/markdown');
    const second = page.locator('.md-body p', { hasText: 'Second paragraph' });
    await expect(second).toBeVisible();
    const margin = await second.evaluate((element) => parseFloat(getComputedStyle(element).marginTop));
    expect(margin).toBeGreaterThan(4);
  });

  test('D2: long code lines and wide tables can be scrolled', async ({ page }) => {
    const longLine = `const values = [${Array.from({ length: 120 }, (_, index) => `'value_${index}'`).join(', ')}];`;
    await openBuffer(page, 'long.ts', `// short\n${longLine}\n`);
    const scroller = page.locator('.text-scroll');
    await expect(scroller).toBeVisible();
    const metrics = await scroller.evaluate((element) => ({
      overflow: getComputedStyle(element).overflowX,
      scrollable: element.scrollWidth > element.clientWidth,
    }));
    expect(metrics.overflow).toBe('auto');
    expect(metrics.scrollable).toBe(true);

    const columns = Array.from({ length: 24 }, (_, index) => `Header ${index + 1}`);
    await openBuffer(
      page,
      'wide.md',
      `| ${columns.join(' | ')} |\n| ${columns.map(() => '---').join(' | ')} |\n| ${columns.map(() => 'cell').join(' | ')} |\n`,
      'text/markdown',
    );
    const wrapper = page.locator('.table-scroll');
    await expect(wrapper).toBeVisible();
    expect(await wrapper.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  });

  test('U1: menus close on outside click and Escape', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await expect(page.locator('.menu-dropdown')).toBeVisible();
    await page.mouse.click(600, 500);
    await expect(page.locator('.menu-dropdown')).toHaveCount(0);

    await page.getByRole('button', { name: 'View', exact: true }).click();
    await expect(page.locator('.menu-dropdown')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.menu-dropdown')).toHaveCount(0);
  });

  test('U2: F1 opens the shortcut sheet', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'A quiet place to read.' })).toBeVisible();
    await page.locator('body').click();
    await page.keyboard.press('F1');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  });

  test('U3: empty text files finish loading', async ({ page }) => {
    await openBuffer(page, 'empty.txt', '');
    await expect(page.getByText('This file is empty.')).toBeVisible();
    await expect(page.locator('.pane-progress.is-loading')).toHaveCount(0);
  });

  test('C1 and C2: front matter becomes properties; fenced code is coloured', async ({ page }) => {
    await openBuffer(page, 'fm.md', '---\ntitle: Doc\n---\n\n# Real heading\n\n```js\nconst a = 1;\n```\n', 'text/markdown');
    await expect(page.locator('.md-frontmatter')).toBeVisible();
    await expect(page.locator('.md-body :is(h1, h2)').first()).toHaveText('Real heading');
    await expect(page.locator('.md-body pre [class^="hljs-"]').first()).toBeVisible();
  });

  test('U5: anchor links scroll inside the document', async ({ page }) => {
    const filler = 'Some text that takes space. '.repeat(200);
    await openBuffer(page, 'toc.md', `# Doc\n\n[Go to the end](#the-end)\n\n${filler}\n\n## The end\n\nDone.\n`, 'text/markdown');
    await page.locator('.md-body a', { hasText: 'Go to the end' }).click();
    await expect.poll(() => page.locator('.md-scroll').evaluate((element) => element.scrollTop), { timeout: 4000 }).toBeGreaterThan(200);
  });

  test('D9: Markdown table alignment is respected', async ({ page }) => {
    await openBuffer(page, 'align.md', '| Name | Qty |\n| --- | ---: |\n| A | 4 |\n', 'text/markdown');
    const cell = page.locator('.md-body td[align="right"]');
    await expect(cell).toBeVisible();
    expect(await cell.evaluate((element) => getComputedStyle(element).textAlign)).toBe('right');
  });

  test('O4: document styles cannot overlay the app', async ({ page }) => {
    await openBuffer(
      page,
      'overlay.html',
      '<html><body><h1 style="position:fixed;top:0;left:0;z-index:99999">Overlay</h1><p>Body</p></body></html>',
      'text/html',
    );
    const heading = page.locator('.html-body h1');
    await expect(heading).toBeVisible();
    expect(await heading.evaluate((element) => getComputedStyle(element).position)).toBe('static');
  });

  test('P2: find in a long document stays fast and uncapped', async ({ page }) => {
    await openFixture(page, 'long-manual.md');
    await expect(page.locator('.outline-item').first()).toBeVisible();
    await page.keyboard.press('Control+f');
    const started = Date.now();
    await page.locator('.find-bar input').fill('reader');
    await expect(page.locator('.find-count')).toContainText('/ 1,500', { timeout: 3000 });
    expect(Date.now() - started).toBeLessThan(1500);
  });

  test('P3: a large code file renders only visible lines', async ({ page }) => {
    await openFixture(page, 'big-module.ts');
    await expect(page.locator('.is-virtual')).toBeVisible();
    expect(await page.locator('.vline').count()).toBeLessThan(500);
  });

  test('U6: PDF find reaches pages that are not rendered', async ({ page }) => {
    await openFixture(page, 'three-hundred-pages.pdf');
    await expect(page.locator('.pdf-page').first()).toBeVisible({ timeout: 10000 });
    expect(await page.locator('.pdf-page').count()).toBeLessThan(12);
    await page.keyboard.press('Control+f');
    await page.locator('.find-bar input').fill('UNIQUELASTPAGE');
    await expect(page.locator('.find-count')).toContainText('1 / 1', { timeout: 15000 });
    await expect(page.locator('.pdf-page[data-page="300"]')).toBeAttached({ timeout: 8000 });
  });

  test('U6: XML find opens collapsed nodes', async ({ page }) => {
    await openFixture(page, 'schema.xsd');
    await expect(page.locator('.xml-tree')).toBeVisible();
    await page.keyboard.press('Control+f');
    await page.locator('.find-bar input').fill('DEEPNEEDLE');
    await expect(page.locator('.xml-node.is-found')).toBeVisible();
  });

  test('accessibility: no critical axe violations', async ({ page }) => {
    await page.goto('/');
    const empty = await new AxeBuilder({ page }).analyze();
    expect(empty.violations.filter((violation) => violation.impact === 'critical')).toEqual([]);

    await openBuffer(page, 'a11y.md', '# Accessible\n\nA paragraph with a [link](https://example.com).\n', 'text/markdown');
    await expect(page.getByRole('heading', { name: 'Accessible' })).toBeVisible();
    const documentView = await new AxeBuilder({ page }).analyze();
    expect(documentView.violations.filter((violation) => violation.impact === 'critical')).toEqual([]);

    await page.keyboard.press('Control+,');
    await expect(page.getByRole('dialog', { name: 'Preferences' })).toBeVisible();
    const dialog = await new AxeBuilder({ page }).include('.modal').analyze();
    expect(dialog.violations.filter((violation) => violation.impact === 'critical')).toEqual([]);
  });
});

test.describe('0.2.2 regressions', () => {
  test('JSON and YAML files can be edited and saved', async ({ page }) => {
    await openBuffer(page, 'config.json', '{\n  "name": "old"\n}\n');
    await expect(page.locator('.json-tree')).toBeVisible();
    await openEditor(page);
    const editor = page.locator('.text-editor-area');
    await expect(editor).toHaveValue('{\n  "name": "old"\n}\n');
    await editor.fill('{\n  "name": "new"\n}\n');
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.text-editor-state')).toHaveText('Saved');
    await expect(page.getByText('Saved config.json.')).toBeVisible();
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.locator('.json-tree')).toContainText('"new"');
    await expect(page.locator('.status-readonly')).toHaveText('Read only');

    await openBuffer(page, 'config.yaml', 'name: old\n');
    await expect(page.locator('.text-body')).toBeVisible();
    await openEditor(page);
    await expect(page.locator('.text-editor-area')).toHaveValue('name: old\n');
    await page.locator('.text-editor-area').fill('name: new\n');
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.text-editor-state')).toHaveText('Saved');
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.locator('.text-body')).toContainText('name: new');
  });
});
