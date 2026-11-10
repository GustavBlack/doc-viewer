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

async function openBuffer(page: import('@playwright/test').Page) {
  await page.goto('/');
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a document' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'outline.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(markdownWithSections()),
  });
}

test('long outline jumps glide for at most the chosen duration', async ({ page }) => {
  await openBuffer(page);
  await expect(page.locator('.outline-item')).toHaveCount(11);

  await page.evaluate(() => {
    const scroll = document.querySelector('.md-scroll');
    if (!scroll) throw new Error('missing scroll element');
    const timing = { start: 0, first: 0, last: 0 };
    (window as unknown as { __timing: typeof timing }).__timing = timing;
    scroll.addEventListener('scroll', () => {
      const now = performance.now();
      if (!timing.first) timing.first = now;
      timing.last = now;
    });
  });

  await page.evaluate(() => {
    (window as unknown as { __timing: { start: number } }).__timing.start = performance.now();
  });

  await page.locator('.outline-item').filter({ hasText: 'Section 8' }).click();
  await page.waitForTimeout(2400);

  const elapsed = await page.evaluate(() => {
    const timing = (window as unknown as { __timing: { start: number; last: number } }).__timing;
    return timing.last - timing.start;
  });
  // Jump time grows with distance up to the two-second maximum (U12).
  expect(elapsed).toBeGreaterThan(800);
  expect(elapsed).toBeLessThan(2400);
});

test('auto-scroll speed preference can switch the outline jump to instant', async ({ page }) => {
  await openBuffer(page);
  await expect(page.locator('.outline-item')).toHaveCount(11);

  // Cycle Slow -> Medium -> Fast -> Instant from the reading popover.
  await page.getByRole('button', { name: 'Reading settings' }).click();
  const stepper = page.locator('.reading-popover .context-stepper').filter({ hasText: 'Auto-scroll' });
  await expect(stepper).toBeVisible();
  for (let step = 0; step < 3; step += 1) {
    await stepper.getByRole('button', { name: 'Increase auto-scroll' }).click();
  }
  await expect(stepper).toContainText('Instant');
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    const scroll = document.querySelector('.md-scroll');
    if (!scroll) throw new Error('missing scroll element');
    const timing = { start: 0, last: 0 };
    (window as unknown as { __instantTiming: typeof timing }).__instantTiming = timing;
    scroll.addEventListener('scroll', () => {
      const now = performance.now();
      if (!timing.start) timing.start = now;
      timing.last = now;
    });
  });

  await page.locator('.outline-item').filter({ hasText: 'Section 8' }).click();
  await page.waitForTimeout(600);

  const elapsed = await page.evaluate(() => {
    const timing = (
      window as unknown as { __instantTiming: { start: number; last: number } }
    ).__instantTiming;
    return timing.last - timing.start;
  });
  expect(elapsed).toBeLessThan(400);

  const scroll = page.locator('.md-scroll');
  const paneBox = await scroll.boundingBox();
  const headingBox = await page.getByRole('heading', { name: 'Section 8' }).boundingBox();
  expect(paneBox).not.toBeNull();
  expect(headingBox).not.toBeNull();
  expect(Math.abs((headingBox?.y ?? 0) - (paneBox?.y ?? 0))).toBeLessThan(4);
});

test('outline jump wins over an in-flight wheel easing animation', async ({ page }) => {
  await openBuffer(page);
  await expect(page.locator('.outline-item')).toHaveCount(11);

  const scroll = page.locator('.md-scroll');
  const scrollBox = await scroll.boundingBox();
  expect(scrollBox).not.toBeNull();

  await page.mouse.move(
    (scrollBox?.x ?? 0) + (scrollBox?.width ?? 0) / 2,
    (scrollBox?.y ?? 0) + (scrollBox?.height ?? 0) / 2,
  );
  await page.mouse.wheel(0, 600);

  await page.locator('.outline-item').filter({ hasText: 'Section 8' }).click();
  await page.waitForTimeout(2300);

  const paneBox = await scroll.boundingBox();
  const headingBox = await page.getByRole('heading', { name: 'Section 8' }).boundingBox();
  expect(paneBox).not.toBeNull();
  expect(headingBox).not.toBeNull();
  expect(Math.abs((headingBox?.y ?? 0) - (paneBox?.y ?? 0))).toBeLessThan(4);
});
