import path from 'node:path';

import type { Page } from '@playwright/test';

const FIXTURES = path.resolve('tests', 'fixtures', 'generated');

/** Open an in-memory document through the browser file picker. */
export async function openBuffer(page: Page, name: string, contents: string, mimeType = 'text/plain'): Promise<void> {
  await page.goto('/');
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a document' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name, mimeType, buffer: Buffer.from(contents) });
}

/** Open a generated fixture file. */
export async function openFixture(page: Page, name: string): Promise<void> {
  await page.goto('/');
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open a document' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(path.join(FIXTURES, name));
}
