import {
  computePageGeometry,
  DEFAULT_DPI,
  paginate,
  type ResolvedChart,
} from '@rendara/report-engine';
import {
  goldenInvoiceTemplate,
  type ChartElement,
  type FontSpec,
  type RendaraTemplate,
} from '@rendara/report-schema';
import { describe, expect, it } from 'vitest';

import { buildChartContent, CHART_PALETTE_COLORS } from './chart-view-model';
import { buildPageViewModel } from './page-view-model';
import { renderDocumentToPdf } from './pdf/render-pdf';
import { serializePageToHtml } from './serialize-page-html';

const defaultFont: FontSpec = { family: 'Inter', sizePt: 10 };

const baseChart: ChartElement = {
  id: 'el_chart_1',
  type: 'chart',
  chartType: 'bar',
  title: 'Quarterly Revenue',
  palette: 'indigo',
  showLegend: true,
  showValues: true,
  showGrid: true,
  frame: { xMm: 15, yMm: 40, wMm: 120, hMm: 70 },
  z: 5,
  dataPoints: [
    { label: 'Q1', value: 42 },
    { label: 'Q2', value: 68 },
    { label: 'Q3', value: 54 },
    { label: 'Q4', value: 89 },
  ],
};

describe('buildChartContent — pure SVG & PDF chart geometry', () => {
  it('renders vertical bar charts with bars, gridlines, value labels, and legend', () => {
    const view = buildChartContent(baseChart, undefined, defaultFont, DEFAULT_DPI, 450, 260);
    expect(view.kind).toBe('chart');
    expect(view.chartType).toBe('bar');
    expect(view.ariaLabel).toBe('Quarterly Revenue (bar chart)');
    // 4 data bars + 4 legend swatches
    expect(view.rects).toHaveLength(8);
    expect(view.rects[0]?.fill).toBe(CHART_PALETTE_COLORS.indigo[0]);
    expect(view.lines.some((l) => l.dashed)).toBe(true);
    expect(view.texts.some((t) => t.text === 'Quarterly Revenue')).toBe(true);
    expect(view.texts.some((t) => t.text === '89')).toBe(true);
  });

  it('renders horizontalBar, line, area, pie, and donut chart types cleanly', () => {
    const hbar = buildChartContent(
      { ...baseChart, chartType: 'horizontalBar', palette: 'emerald' },
      undefined,
      defaultFont,
      DEFAULT_DPI,
      450,
      260,
    );
    expect(hbar.rects[0]?.fill).toBe(CHART_PALETTE_COLORS.emerald[0]);

    const line = buildChartContent(
      { ...baseChart, chartType: 'line', palette: 'ocean' },
      undefined,
      defaultFont,
      DEFAULT_DPI,
      450,
      260,
    );
    expect(line.paths).toHaveLength(1);
    expect(line.paths[0]?.pdfOpen).toBe(true);
    expect(line.circles).toHaveLength(4);

    const area = buildChartContent(
      { ...baseChart, chartType: 'area', palette: 'amber' },
      undefined,
      defaultFont,
      DEFAULT_DPI,
      450,
      260,
    );
    expect(area.paths).toHaveLength(2);
    expect(area.paths[0]?.fillOpacity).toBe(0.16);

    const pie = buildChartContent(
      { ...baseChart, chartType: 'pie', palette: 'vibrant' },
      undefined,
      defaultFont,
      DEFAULT_DPI,
      360,
      260,
    );
    expect(pie.paths).toHaveLength(4);
    expect(pie.paths[0]?.d).toContain('A ');

    const donut = buildChartContent(
      { ...baseChart, chartType: 'donut', palette: 'vibrant' },
      undefined,
      defaultFont,
      DEFAULT_DPI,
      360,
      260,
    );
    expect(donut.paths).toHaveLength(4);
    // Total sum inside donut centre (42 + 68 + 54 + 89 = 253)
    expect(donut.texts.some((t) => t.text === '253')).toBe(true);
  });

  it('handles empty series, single 100% pie slice, negative bars, and large numbers', () => {
    const empty = buildChartContent(
      { ...baseChart, dataPoints: [] },
      undefined,
      defaultFont,
      DEFAULT_DPI,
      300,
      200,
    );
    expect(empty.texts.some((t) => t.text === 'No chart data')).toBe(true);

    const singleSlice = buildChartContent(
      { ...baseChart, chartType: 'donut', dataPoints: [{ label: 'Only', value: 100 }] },
      undefined,
      defaultFont,
      DEFAULT_DPI,
      300,
      200,
    );
    expect(singleSlice.paths).toHaveLength(1);

    const resolved: ResolvedChart = {
      points: [
        { label: 'Loss Quarter With Long Label', value: -25_000, formattedValue: '-$25k' },
        { label: 'Enterprise Expansion', value: 1_500_000, formattedValue: '$1.5M' },
      ],
      errors: [],
      diagnostics: [],
    };
    const negBar = buildChartContent(baseChart, resolved, defaultFont, DEFAULT_DPI, 400, 240);
    expect(negBar.texts.some((t) => t.text === '$1.5M')).toBe(true);
  });

  it('serializes chart SVG safely (escaping HTML) and exports vector PDF bytes', () => {
    const xssChart: ChartElement = {
      ...baseChart,
      title: 'Sales <script>alert(1)</script>',
      style: { padding: { top: 2, right: 2, bottom: 2, left: 2 }, fill: '#F8FAFC' },
    };
    const template: RendaraTemplate = {
      ...goldenInvoiceTemplate,
      header: { elements: [] },
      body: { elements: [xssChart] },
      footer: { elements: [] },
    };
    const doc = paginate(template, new Map());
    const geo = computePageGeometry(template.page);
    const vm = buildPageViewModel(doc.pages[0], geo, { template });

    const html = serializePageToHtml(vm);
    expect(html).toContain('class="rdr-chart"');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Sales &lt;script&gt;alert(1)&lt;/script&gt;');

    const pdf = renderDocumentToPdf({ document: doc, template });
    expect(pdf.pageCount).toBe(1);
    expect(pdf.bytes.byteLength).toBeGreaterThan(400);
  });
});
