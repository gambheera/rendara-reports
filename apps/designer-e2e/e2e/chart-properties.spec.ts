import { expect, test } from '@playwright/test';
import { expectNoAxeViolations } from '../../../tools/testing/axe';

const INVOICE_SAMPLE = JSON.stringify({
  invoice: {
    lineItems: [
      { description: 'Design consultation', amount: 960 },
      { description: 'Platform licence', amount: 1450 },
      { description: 'Support retainer', amount: 600 },
    ],
  },
});

test.describe('Chart authoring, JSON binding & accessibility', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('inserts a Bar Chart, customizes type/palette/static points, binds Invoice JSON, and passes @a11y', async ({
    page,
  }) => {
    await page.goto('/');

    // 1. Click "Add Bar Chart" in the left Insert bar
    const barTile = page.getByRole('button', { name: 'Add Bar Chart', exact: true });
    await barTile.scrollIntoViewIfNeeded();
    await barTile.click();

    const chartSvg = page.locator('[data-element-type="chart"] svg.rdr-chart');
    await expect(chartSvg).toBeVisible();
    await expect(chartSvg).toHaveAttribute('aria-label', 'Quarterly Revenue (bar chart)');

    // 2. Customize chart title, palette, and chart type in Properties
    const titleInput = page.getByLabel('Chart title');
    await titleInput.fill('Line Item Breakdown');
    await expect(chartSvg).toContainText('Line Item Breakdown');

    await page.getByRole('button', { name: 'Palette Vibrant' }).click();
    await page.getByLabel('Chart type', { exact: true }).selectOption('donut');
    await expect(chartSvg).toHaveAttribute('aria-label', 'Line Item Breakdown (donut chart)');

    // 3. Add a 5th static data point and edit its value
    await page.getByRole('button', { name: '+ Add data point' }).click();
    await page.getByLabel('Point 5 label').fill('Q5');
    await page.getByLabel('Point 5 value').fill('110');
    await expect(chartSvg).toContainText('363'); // 42 + 68 + 54 + 89 + 110

    // 4. WCAG 2.2 AA check with Chart + Appearance inspector open in static mode
    await expectNoAxeViolations(page);

    // 5. Upload sample JSON in the Data tab and bind chart to invoice.lineItems
    await page.getByRole('tab', { name: 'Data' }).click();
    await page.locator('rdr-data-panel input[type="file"]').setInputFiles({
      name: 'invoice-sample.json',
      mimeType: 'application/json',
      buffer: Buffer.from(INVOICE_SAMPLE),
    });
    await expect(page.getByRole('tree', { name: 'Sample data fields' })).toBeVisible();

    await page.getByRole('button', { name: 'JSON Binding' }).click();
    await page.getByLabel('Value expression').fill('$.amount');
    await page.getByLabel('Value format', { exact: true }).selectOption('currency:USD');

    await expect(page.getByText('3 data point(s) resolved from sample JSON')).toBeVisible();
    await expect(chartSvg).toContainText('$960.00');

    // 6. WCAG 2.2 AA check in bound mode
    await expectNoAxeViolations(page);
  });
});
