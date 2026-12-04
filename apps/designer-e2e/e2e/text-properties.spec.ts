import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from '../../../tools/testing/axe';

/**
 * E6-S1 — Text control. Exercises the acceptance end-to-end: add a text element,
 * edit its literal content and style through the Properties panel, and confirm the
 * canvas (the shared renderer in design mode) re-renders live — the same renderer
 * the viewer uses, so what is edited is what renders.
 */
test.describe('Text properties', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('edits literal text, semantic type, font, colour, alignment and box appearance live', async ({
    page,
  }) => {
    await page.goto('/');

    // Adding a Text control auto-selects it, so Properties shows Layout + Text + Appearance.
    await page.getByRole('button', { name: 'Add Text' }).click();
    await expect(page.locator('[data-element-id]')).toHaveCount(1);

    // The canvas renders the default literal text.
    const canvas = page.locator('rdr-report-document');
    await expect(canvas.getByText('Text', { exact: true })).toBeVisible();

    // Editing the content re-renders the canvas live with the new string.
    await page.getByLabel('Content').fill('Invoice Summary');
    const run = canvas.getByText('Invoice Summary', { exact: true });
    await expect(run).toBeVisible();

    // Apply Heading 1 preset (18 pt bold), then customize font family, italic, colour & alignment.
    await page.getByLabel('Text type').selectOption('h1');
    await expect(page.getByRole('button', { name: 'Bold' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.getByLabel('Font family').selectOption('Playfair Display');
    const italic = page.getByRole('button', { name: 'Italic' });
    await italic.click();
    await expect(italic).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Indigo text swatch' }).click();
    await page.getByRole('button', { name: 'Align text center' }).click();

    await expect(run).toHaveCSS('font-style', 'italic');
    await expect(run).toHaveCSS('text-align', 'center');
    await expect(run).toHaveCSS('color', 'rgb(79, 70, 229)');

    // Style the text box Appearance (background fill + bottom rule + padding).
    await page.getByLabel('Background fill').check();
    await page.getByLabel('Border', { exact: true }).selectOption('bottom');
    await page.getByLabel('Pad top').fill('2');

    // The populated Properties form (including swatches, toggles, Appearance) has zero a11y violations.
    await expectNoAxeViolations(page);
  });

  test('inserts Typography & Document blocks (Heading, Callout Note, Status Badge, Page Number) live', async ({
    page,
  }) => {
    await page.goto('/');
    const canvas = page.locator('rdr-report-document');

    await page.getByRole('button', { name: 'Add Heading' }).click();
    await expect(canvas.getByText('Report Heading', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Text type')).toHaveValue('h1');

    await page.getByRole('button', { name: 'Add Callout Note' }).click();
    await expect(
      canvas.getByText('Note: Add important context or instructions here.', { exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel('Background fill')).toBeChecked();

    await page.getByRole('button', { name: 'Add Status Badge' }).click();
    await expect(canvas.getByText('APPROVED', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Add Page Number' }).click();
    // Engine resolves {{pageNumber}} and {{pageCount}} live on the sheet!
    await expect(canvas.getByText('Page 1 of 1', { exact: true })).toBeVisible();

    await expectNoAxeViolations(page);
  });
});
