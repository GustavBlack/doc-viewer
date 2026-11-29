import { expect, test, type Page } from '@playwright/test';

import { openBuffer, openFixture } from './helpers';

/** Move the pointer into the top-right reveal zone of the first pane. */
async function revealEdit(page: Page): Promise<void> {
  const pane = page.locator('.pane').first();
  const box = await pane.boundingBox();
  if (!box) throw new Error('No pane is open.');
  await page.mouse.move(box.x + box.width - 20, box.y + 20);
}

async function openEditor(page: Page): Promise<void> {
  await revealEdit(page);
  await page.getByRole('button', { name: 'Edit document' }).click();
  await expect(page.locator('.text-editor-area')).toBeVisible();
}

test.describe('Inline editing', () => {
  test('the edit control appears for plain-text documents, near the top-right corner', async ({ page }) => {
    await openBuffer(page, 'notes.txt', 'First line\nSecond line');
    await expect(page.locator('.text-body')).toBeVisible();

    const edit = page.getByRole('button', { name: 'Edit document' });
    await expect(edit).toHaveCount(1);
    await expect.poll(() => edit.evaluate((element) => getComputedStyle(element).opacity)).toBe('0');

    const pane = page.locator('.pane').first();
    const box = await pane.boundingBox();
    expect(box).not.toBeNull();
    const menu = page.getByRole('button', { name: 'Document menu' });
    const before = await menu.boundingBox();
    await revealEdit(page);
    await expect.poll(() => edit.evaluate((element) => getComputedStyle(element).opacity)).toBe('1');
    const after = await menu.boundingBox();
    expect(after?.x).toBe(before?.x);
    expect(after?.y).toBe(before?.y);

    await openBuffer(page, 'notes.md', '# Title\n\nBody text.', 'text/markdown');
    await expect(page.getByRole('heading', { name: 'Title' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit document' })).toHaveCount(1);

    await openBuffer(page, 'notes.log', 'a log line');
    await expect(page.locator('.text-body')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit document' })).toHaveCount(1);

    await openBuffer(page, 'config.json', '{"name":"old"}');
    await expect(page.locator('.json-tree')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit document' })).toHaveCount(1);

    await openBuffer(page, 'config.yaml', 'name: old\n');
    await expect(page.locator('.text-body')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit document' })).toHaveCount(1);
  });

  test('Markdown edit mode shows the source and Done renders the edit', async ({ page }) => {
    await openBuffer(page, 'typo.md', '# Title\n\nBody text.\n', 'text/markdown');
    await expect(page.getByRole('heading', { name: 'Title' })).toBeVisible();

    await openEditor(page);
    const editor = page.locator('.text-editor-area');
    await expect(editor).toHaveValue('# Title\n\nBody text.\n');
    await expect(page.getByRole('button', { name: 'Done editing' })).toBeVisible();
    await expect(page.locator('.md-body')).toHaveCount(0);

    await editor.fill('# Title\n\nBody text fixed.\n');
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.text-editor-state')).toHaveText('Saved');
    await expect(page.getByText('Saved typo.md.')).toBeVisible();

    await page.locator('.text-editor-bar').getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Title' })).toBeVisible();
    await expect(page.getByText('Body text fixed.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit document' })).toHaveCount(1);
    await expect(page.locator('.status-readonly')).toHaveText('Read only');
  });

  test('text edit mode keeps line breaks and saves with Ctrl+S', async ({ page }) => {
    await openBuffer(page, 'notes.txt', 'line one\nline two');
    await expect(page.locator('.text-body')).toBeVisible();

    await openEditor(page);
    const editor = page.locator('.text-editor-area');
    await expect(editor).toHaveValue('line one\nline two');
    const font = await editor.evaluate((element) => getComputedStyle(element).fontFamily);
    expect(font.toLowerCase()).toContain('mono');

    await editor.fill('line one\nline two\nline three');
    await editor.press('Control+s');
    await expect(page.locator('.text-editor-state')).toHaveText('Saved');
    await expect(page.getByText('Saved notes.txt.')).toBeVisible();

    await page.locator('.text-editor-bar').getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.locator('.text-body')).toContainText('line three');
    await expect(page.locator('.status-readonly')).toHaveText('Read only');
  });

  test('leaving edit mode with unsaved changes prompts Save, Discard, or Cancel', async ({ page }) => {
    await openBuffer(page, 'notes.txt', 'original');
    await expect(page.locator('.text-body')).toBeVisible();

    await openEditor(page);
    const editor = page.locator('.text-editor-area');
    await editor.fill('changed');
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Done', exact: true }).click();

    const dialog = page.getByRole('dialog', { name: 'Unsaved changes' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('notes.txt');

    await dialog.locator('.unsaved-actions').getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(editor).toHaveValue('changed');

    await page.locator('.text-editor-bar').getByRole('button', { name: 'Done', exact: true }).click();
    await expect(dialog).toBeVisible();
    await dialog.locator('.unsaved-actions').getByRole('button', { name: 'Discard' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.text-body')).toContainText('original');
    await expect(page.locator('.text-editor-area')).toHaveCount(0);

    await openEditor(page);
    await page.locator('.text-editor-area').fill('saved change');
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Done', exact: true }).click();
    await expect(dialog).toBeVisible();
    await dialog.locator('.unsaved-actions').getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.text-body')).toContainText('saved change');
    await expect(page.locator('.text-editor-area')).toHaveCount(0);
  });

  test('the status bar reflects editing and unsaved states', async ({ page }) => {
    await openBuffer(page, 'notes.txt', 'status');
    await expect(page.locator('.text-body')).toBeVisible();

    await openEditor(page);
    await expect(page.locator('.status-readonly')).toHaveText('Editing');
    await page.locator('.text-editor-area').fill('status changed');
    await expect(page.locator('.status-readonly')).toHaveText('Unsaved');
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.status-readonly')).toHaveText('Editing');
  });

  test('the edit toggle is keyboard accessible', async ({ page }) => {
    await openBuffer(page, 'notes.txt', 'keyboard');
    await expect(page.locator('.text-body')).toBeVisible();

    const edit = page.getByRole('button', { name: 'Edit document' });
    await edit.focus();
    await edit.press('Enter');
    await expect(page.locator('.text-editor-area')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('.text-editor-area')).toHaveCount(0);
    await expect(page.locator('.text-body')).toBeVisible();

    await edit.focus();
    await edit.press(' ');
    await expect(page.locator('.text-editor-area')).toBeVisible();
  });

  test('New Text File creates an unsaved in-memory document', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New Text File' }).click();

    const editor = page.locator('.text-editor-area');
    await expect(editor).toBeVisible();
    await expect(editor).toHaveValue('');
    await expect(page.locator('.text-editor-title')).toHaveText('Text file.txt');
    await expect(page.locator('.text-editor-state')).toHaveText('Not saved yet');
    await expect(page.locator('.status-readonly')).toHaveText('Unsaved');
    await expect(page.getByRole('button', { name: 'Done editing' })).toBeVisible();

    await editor.fill('Hello from a new file.');
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Done', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Unsaved changes' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Text file.txt');
    await expect(dialog).toContainText('has not been saved yet');

    await dialog.locator('.unsaved-actions').getByRole('button', { name: 'Cancel' }).click();
    await expect(editor).toHaveValue('Hello from a new file.');

    await page.locator('.text-editor-bar').getByRole('button', { name: 'Done', exact: true }).click();
    await expect(dialog).toBeVisible();
    await dialog.locator('.unsaved-actions').getByRole('button', { name: 'Discard' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.text-editor-area')).toHaveCount(0);
    await expect(page.locator('.status-readonly')).toHaveText('Unsaved');

    await page.getByRole('button', { name: 'Document menu' }).click();
    await page.getByRole('menuitem', { name: 'Close Pane' }).click();
    await expect(dialog).toBeVisible();
    await dialog.locator('.unsaved-actions').getByRole('button', { name: 'Discard' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.pane')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'A quiet place to read.' })).toBeVisible();

    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New Text File' }).click();
    await page.locator('.text-editor-area').fill('Saved new text.');
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.text-editor-state')).toHaveText('Saved');
    await expect(page.getByText('Saved Text file.txt.')).toBeVisible();
    await page.locator('.text-editor-bar').getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.locator('.text-body')).toContainText('Saved new text.');
    await expect(page.locator('.status-readonly')).toHaveText('Read only');
  });

  test('the empty state offers a new text file', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'New text file' }).click();
    await expect(page.locator('.text-editor-area')).toBeVisible();
    await expect(page.locator('.text-editor-title')).toHaveText('Text file.txt');
  });

  test('closing a pane with unsaved changes warns before discarding', async ({ page }) => {
    await openBuffer(page, 'notes.txt', 'original');
    await expect(page.locator('.text-body')).toBeVisible();

    await openEditor(page);
    await page.locator('.text-editor-area').fill('changed');

    await page.getByRole('button', { name: 'Document menu' }).click();
    await page.getByRole('menuitem', { name: 'Close Pane' }).click();

    const dialog = page.getByRole('dialog', { name: 'Unsaved changes' });
    await expect(dialog).toBeVisible();
    await dialog.locator('.unsaved-actions').getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.pane')).toHaveCount(1);

    await page.getByRole('button', { name: 'Document menu' }).click();
    await page.getByRole('menuitem', { name: 'Close Pane' }).click();
    await expect(dialog).toBeVisible();
    await dialog.locator('.unsaved-actions').getByRole('button', { name: 'Discard' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.pane')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'A quiet place to read.' })).toBeVisible();
  });

  test('the edit control is hidden for a PDF', async ({ page }) => {
    await openFixture(page, 'three-hundred-pages.pdf');
    await expect(page.locator('.pdf-page').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Edit document' })).toHaveCount(0);
    await expect(page.locator('.status-readonly')).toHaveText('Read only');
  });
});
