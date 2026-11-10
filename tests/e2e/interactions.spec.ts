import { expect, test } from '@playwright/test';

function markdownWithSections(): string {
  const paragraphs = Array.from(
    { length: 12 },
    (_, index) =>
      `Paragraph ${index + 1}: a calm sentence with enough words to occupy a line in the reading view.`,
  ).join('\n\n');

  const sections = Array.from(
    { length: 10 },
    (_, index) => `## Section ${index + 1}\n\n${paragraphs}`,
  ).join('\n\n');

  return `# Outline scroll test\n\n${sections}\n`;
}

function spreadsheetCsv(): string {
  return [
    'Name,Notes,Amount',
    'Alpha,"A very long note that should wrap across several lines in the grid so the full contents are visible without clipping",10',
    'Beta,"Short note",20',
    'Gamma,"Another note",30',
  ].join('\n');
}

async function openBuffer(
  page: import('@playwright/test').Page,
  name: string,
  mimeType: string,
  contents: string,
) {
  await page.goto('/');
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a document' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name,
    mimeType,
    buffer: Buffer.from(contents),
  });
}

test.describe('Reading interactions', () => {
  test('outline selection scrolls the heading to the top of the pane', async ({ page }) => {
    await openBuffer(page, 'outline.md', 'text/markdown', markdownWithSections());

    await expect(page.locator('.outline-item')).toHaveCount(11);
    await page.locator('.outline-item').filter({ hasText: 'Section 8' }).click();

    const scroll = page.locator('.md-scroll');
    await expect
      .poll(async () => scroll.evaluate((element) => element.scrollTop), { timeout: 4000 })
      .toBeGreaterThan(100);

    // The jump is intentionally two seconds long; wait for it to settle.
    await page.waitForTimeout(2200);

    const scrollBox = await scroll.boundingBox();
    const headingBox = await page.getByRole('heading', { name: 'Section 8' }).boundingBox();

    expect(scrollBox).not.toBeNull();
    expect(headingBox).not.toBeNull();
    expect(Math.abs((headingBox?.y ?? 0) - (scrollBox?.y ?? 0))).toBeLessThan(4);
  });

  test('does not restore open panes after the window reopens', async ({ page }) => {
    await openBuffer(page, 'temporary.md', 'text/markdown', '# Temporary document\n\nRead me once.');
    await expect(page.getByRole('heading', { name: 'Temporary document' })).toBeVisible();

    await page.reload();

    await expect(page.getByRole('heading', { name: 'A quiet place to read.' })).toBeVisible();
    await expect(page.locator('.pane')).toHaveCount(0);
  });

  test('reading popover overrides the reading typeface', async ({ page }) => {
    await openBuffer(page, 'typeface.md', 'text/markdown', '# Typeface test\n\nA paragraph to read.');
    await expect(page.getByRole('heading', { name: 'Typeface test' })).toBeVisible();

    await page.getByRole('button', { name: 'Reading settings' }).click();
    const newsreader = page.locator('.reading-popover .context-face').filter({ hasText: 'Newsreader' });
    await expect(newsreader).toBeVisible();
    await newsreader.click();

    const font = await page.locator('.md-body').evaluate(
      (element) => getComputedStyle(element).fontFamily,
    );
    expect(font).toContain('Newsreader');
  });

  test('spreadsheet cells wrap and columns and rows resize', async ({ page }) => {
    await openBuffer(page, 'grid.csv', 'text/csv', spreadsheetCsv());
    await expect(page.locator('.sheet-table')).toBeVisible();

    const wrapButton = page.getByRole('button', { name: 'Wrap cell text' });
    await wrapButton.click();
    await expect(wrapButton).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.sheet-table')).toHaveClass(/is-wrapped/);

    const longCell = page
      .locator('.sheet-cell', { hasText: 'A very long note' })
      .first()
      .locator('.sheet-cell-wrap');
    await expect(longCell).toBeVisible();

    const wrappedMetrics = await longCell.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
    expect(wrappedMetrics.scrollHeight).toBeLessThanOrEqual(wrappedMetrics.clientHeight + 1);

    const firstRow = page.locator('tbody tr.sheet-row').first();
    const rowHeightBefore = (await firstRow.boundingBox())?.height ?? 0;
    expect(rowHeightBefore).toBeGreaterThan(28);

    const tableWidthBefore = await page
      .locator('.sheet-table')
      .evaluate((element) => element.getBoundingClientRect().width);

    const columnHandle = page.locator('.sheet-col-resizer').first();
    const columnBox = await columnHandle.boundingBox();
    expect(columnBox).not.toBeNull();
    await page.mouse.move(
      (columnBox?.x ?? 0) + (columnBox?.width ?? 0) / 2,
      (columnBox?.y ?? 0) + (columnBox?.height ?? 0) / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      (columnBox?.x ?? 0) + (columnBox?.width ?? 0) / 2 + 80,
      (columnBox?.y ?? 0) + (columnBox?.height ?? 0) / 2,
      { steps: 6 },
    );
    await page.mouse.up();
    await page.waitForTimeout(150);

    const tableWidthAfter = await page
      .locator('.sheet-table')
      .evaluate((element) => element.getBoundingClientRect().width);
    expect(tableWidthAfter).toBeGreaterThan(tableWidthBefore + 40);

    const rowHeightBeforeResize = (await firstRow.boundingBox())?.height ?? 0;
    const rowHandle = page.locator('.sheet-row-resizer').first();
    const rowBox = await rowHandle.boundingBox();
    expect(rowBox).not.toBeNull();
    await page.mouse.move(
      (rowBox?.x ?? 0) + (rowBox?.width ?? 0) / 2,
      (rowBox?.y ?? 0) + (rowBox?.height ?? 0) / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      (rowBox?.x ?? 0) + (rowBox?.width ?? 0) / 2,
      (rowBox?.y ?? 0) + (rowBox?.height ?? 0) / 2 + 24,
      { steps: 5 },
    );
    await page.mouse.up();
    await page.waitForTimeout(150);

    const rowHeightAfter = (await firstRow.boundingBox())?.height ?? 0;
    expect(rowHeightAfter).toBeGreaterThan(rowHeightBeforeResize + 12);
  });
});

test('context menu fits in a small window without scrolling (D7)', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await openBuffer(page, 'menu.md', 'text/markdown', ['# Menu', '', 'Some text to click on.'].join('\n'));
  await expect(page.getByRole('heading', { name: 'Menu' })).toBeVisible();
  await page.locator('.md-body p').click({ button: 'right' });
  const menu = page.locator('.context-menu');
  await expect(menu).toBeVisible();
  const fits = await menu.evaluate((element) => element.scrollHeight <= element.clientHeight + 1);
  expect(fits).toBe(true);
});
