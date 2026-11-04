import { expect, test } from '@playwright/test';

test.describe('Doc Viewer shell', () => {
  test('renders the reading room and switches themes', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'A quiet place to read.' })).toBeVisible();
    await expect(page.getByText('Read-only by design.')).toBeVisible();

    await page.getByTitle('Change theme').click();
    const picker = page.getByRole('dialog', { name: 'Theme picker' });
    await expect(picker).toBeVisible();
    await expect(picker.getByText('Warm Ink')).toBeVisible();
    await expect(picker.getByText('Paper White')).toBeVisible();

    await picker.getByText('Paper White').click();
    await expect(page.getByTitle('Change theme')).toContainText('Paper White');
  });

  test('opens a Markdown document without crashing', async ({ page }) => {
    await page.goto('/');

    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Open a document' }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'sample.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Reading room\n\nA quiet place to read a document.'),
    });

    await expect(page.getByRole('heading', { name: 'Reading room' })).toBeVisible();
    await expect(page.getByText('A quiet place to read a document.')).toBeVisible();
    await expect(page.getByText('A quiet place to read.')).toBeHidden();
  });

  test('opens preferences and switches tabs', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('button', { name: 'Preferences', exact: true }).click();
    await page.getByText('Reading Settings').click();

    const dialog = page.getByRole('dialog', { name: 'Preferences' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Reading surface' })).toBeVisible();

    await dialog.getByRole('button', { name: 'Themes', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Themes', exact: true })).toBeVisible();
    await expect(dialog.getByText('Built-in themes cover warm darks')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('opens the keyboard shortcut reference', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('button', { name: 'Help', exact: true }).click();
    await page.getByText('Keyboard Shortcuts').click();

    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
    await expect(dialog.getByText('Open a document')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});
