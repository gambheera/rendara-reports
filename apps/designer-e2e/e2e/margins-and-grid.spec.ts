import { expect, test, type Locator } from '@playwright/test';
import { expectNoAxeViolations } from '../../../tools/testing/axe';

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element has no bounding box');
  return box;
}

test.describe('Page margins & on-page grid', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('toggles the on-page grid from the top bar and resizes page margins interactively', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Top-bar "Show grid" checkbox controls the alignment grid overlaid on the page sheet.
    const gridCheckbox = page.getByLabel('Show grid');
    const pageGrid = page.locator('[data-page-grid]');
    await expect(gridCheckbox).toBeChecked();
    await expect(pageGrid).toHaveCount(1);
    await expect(page.getByText('Saved')).toBeVisible();

    await gridCheckbox.uncheck();
    await expect(pageGrid).toHaveCount(0);
    // Pure view-state: toggling the grid does not mark the template dirty.
    await expect(page.getByText('Saved')).toBeVisible();

    await gridCheckbox.check();
    await expect(pageGrid).toHaveCount(1);

    // 2. Drag the Top margin handle downward on the canvas to increase the top margin.
    const topMarginHandle = page.getByRole('slider', { name: 'Top margin' });
    await expect(topMarginHandle).toHaveAttribute('aria-valuenow', '20');

    const box = await boxOf(topMarginHandle);

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    // Move down by ~37.8 px (~10 mm at 96 dpi / 100% zoom).
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 38, { steps: 8 });
    await page.mouse.up();

    const resizedTop = Number(await topMarginHandle.getAttribute('aria-valuenow'));
    expect(resizedTop).toBeGreaterThanOrEqual(29);
    expect(resizedTop).toBeLessThanOrEqual(31);
    await expect(page.getByText('Unsaved changes')).toBeVisible();

    // 3. Keyboard arrow nudging on Left margin works and updates aria-valuenow live.
    const leftMarginHandle = page.getByRole('slider', { name: 'Left margin' });
    await expect(leftMarginHandle).toHaveAttribute('aria-valuenow', '15');
    await leftMarginHandle.focus();
    await page.keyboard.press('ArrowRight');
    await expect(leftMarginHandle).toHaveAttribute('aria-valuenow', '16');

    // 4. Undo reverts the Left margin nudge, then a second Undo reverts the Top margin drag.
    await page.keyboard.press('Control+z');
    await expect(leftMarginHandle).toHaveAttribute('aria-valuenow', '15');
    await page.keyboard.press('Control+z');
    await expect(topMarginHandle).toHaveAttribute('aria-valuenow', '20');

    // 5. Full shell (including top-bar checkbox and all 4 slider handles) passes WCAG 2.2 AA.
    await expectNoAxeViolations(page);
  });
});
