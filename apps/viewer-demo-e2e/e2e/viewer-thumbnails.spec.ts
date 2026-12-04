import { expect, test } from '@playwright/test';

/**
 * E8-S7 optional thumbnail-rail e2e. The demo host renders the embedded viewer
 * with its default toolbar, which includes the Toggle page thumbnails action and
 * shows the rail by default. Clicking the toggle hides the rail from the DOM (and
 * flips its pressed state); clicking again brings it back.
 */
test.describe('viewer optional thumbnail rail', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Wait for the pipeline to render the chrome (status shows once paginated).
    await expect(page.locator('.rdr-viewer-status')).toBeVisible();
  });

  test('shows the rail and a pressed toggle by default', async ({ page }) => {
    await expect(page.getByRole('navigation', { name: 'Pages' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Toggle page thumbnails' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('toggle hides then re-shows the rail', async ({ page }) => {
    const rail = page.getByRole('navigation', { name: 'Pages' });
    const toggle = page.getByRole('button', { name: 'Toggle page thumbnails' });

    await toggle.click();
    await expect(rail).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await toggle.click();
    await expect(rail).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  test('minimizes the rail while keeping miniature page thumbnails visible and clickable', async ({
    page,
  }) => {
    const rail = page.getByRole('navigation', { name: 'Pages' });
    const thumbs = rail.locator('.rdr-viewer-thumb');
    await expect(thumbs).toHaveCount(4);

    const expandedBox = await rail.boundingBox();
    expect(expandedBox?.width ?? 0).toBeGreaterThan(130);

    await rail.getByRole('button', { name: 'Minimize page thumbnails' }).click();

    const minimizedBox = await rail.boundingBox();
    expect(minimizedBox?.width ?? 999).toBeLessThan(80);

    // All 4 page thumbnails stay visible and interactive at minimum size.
    await expect(thumbs).toHaveCount(4);
    await expect(thumbs.nth(2)).toBeVisible();
    await rail.getByRole('button', { name: 'Go to page 3' }).click();
    await expect(page.getByTestId('evt-pagechange')).toHaveText('current 3 of 4');

    // Expand restores full rail width.
    await rail.getByRole('button', { name: 'Expand page thumbnails' }).click();
    const restoredBox = await rail.boundingBox();
    expect(restoredBox?.width ?? 0).toBeGreaterThan(130);
  });
});
