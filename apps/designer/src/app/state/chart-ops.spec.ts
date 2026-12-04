import { introspect } from '@rendara/report-engine';
import { goldenInvoiceData, type ChartElement } from '@rendara/report-schema';
import { describe, expect, it } from 'vitest';

import { bindElementToPath } from './binding-ops';
import {
  addChartDatum,
  CHART_PALETTE_OPTIONS,
  CHART_TYPE_OPTIONS,
  DEFAULT_CHART_POINTS,
  inferChartSourceFields,
  removeChartDatum,
  setChartCategoryExpr,
  setChartDataMode,
  setChartPalette,
  setChartShowGrid,
  setChartShowLegend,
  setChartShowValues,
  setChartSourceArray,
  setChartTitle,
  setChartType,
  setChartValueExpr,
  setChartValueFormat,
  updateChartDatumLabel,
  updateChartDatumValue,
} from './chart-ops';

const sampleChart: ChartElement = {
  id: 'el_chart_1',
  type: 'chart',
  chartType: 'bar',
  title: 'Quarterly Revenue',
  palette: 'indigo',
  showLegend: true,
  showValues: true,
  showGrid: true,
  frame: { xMm: 15, yMm: 20, wMm: 120, hMm: 70 },
  z: 1,
  dataPoints: [...DEFAULT_CHART_POINTS],
};

describe('chart-ops — pure ChartElement authoring helpers', () => {
  it('exposes all 6 chart types and 6 colour palettes', () => {
    expect(CHART_TYPE_OPTIONS).toHaveLength(6);
    expect(CHART_PALETTE_OPTIONS).toHaveLength(6);
  });

  it('updates chartType, title, palette, and display flags', () => {
    expect(setChartType(sampleChart, 'donut')).toEqual({ chartType: 'donut' });
    expect(setChartTitle(sampleChart, 'Sales Mix')).toEqual({ title: 'Sales Mix' });
    expect(setChartPalette(sampleChart, 'vibrant')).toEqual({ palette: 'vibrant' });
    expect(setChartShowLegend(sampleChart, false)).toEqual({ showLegend: false });
    expect(setChartShowValues(sampleChart, false)).toEqual({ showValues: false });
    expect(setChartShowGrid(sampleChart, false)).toEqual({ showGrid: false });
  });

  it('adds, updates, and removes static dataPoints while protecting the last point', () => {
    const added = addChartDatum(sampleChart);
    expect(added.dataPoints).toHaveLength(5);
    expect(added.dataPoints?.[4]).toEqual({ label: 'Item 5', value: 50 });

    expect(updateChartDatumLabel(sampleChart, 1, 'Quarter 2')?.dataPoints?.[1]?.label).toBe(
      'Quarter 2',
    );
    expect(updateChartDatumLabel(sampleChart, 99, 'Nope')).toBeNull();

    expect(updateChartDatumValue(sampleChart, 0, 125)?.dataPoints?.[0]?.value).toBe(125);
    expect(updateChartDatumValue(sampleChart, 0, Number.NaN)).toBeNull();
    expect(updateChartDatumValue(sampleChart, -1, 10)).toBeNull();

    const removed = removeChartDatum(sampleChart, 0);
    expect(removed?.dataPoints).toHaveLength(3);

    const single: ChartElement = { ...sampleChart, dataPoints: [{ label: 'Only', value: 10 }] };
    expect(removeChartDatum(single, 0)).toBeNull();
    expect(removeChartDatum(single, 5)).toBeNull();
  });

  it('switches between static and bound modes and infers row fields from sample JSON', () => {
    const sampleTree = introspect(goldenInvoiceData).root;
    const toBound = setChartDataMode(sampleChart, 'bound', sampleTree);
    expect(toBound.source).toEqual({
      arrayExpr: 'invoice.lineItems',
      categoryExpr: '$.description',
      valueExpr: '$.quantity',
    });

    const boundChart: ChartElement = { ...sampleChart, ...toBound };
    const keptBound = setChartDataMode(boundChart, 'bound', sampleTree);
    expect(keptBound.source).toEqual(boundChart.source);

    const backToStatic = setChartDataMode(
      { ...boundChart, dataPoints: undefined },
      'static',
      sampleTree,
    );
    expect(backToStatic.source).toBeUndefined();
    expect(backToStatic.dataPoints).toEqual(DEFAULT_CHART_POINTS);
  });

  it('updates bound source array, categoryExpr, valueExpr, and valueFormat', () => {
    const rootArrayTree = introspect([
      { region: 'EMEA', revenue: 420 },
      { region: 'AMER', revenue: 580 },
    ]).root;
    expect(inferChartSourceFields(rootArrayTree, '$')).toEqual({
      categoryExpr: '$.region',
      valueExpr: '$.revenue',
    });

    expect(setChartSourceArray(sampleChart, '   ', rootArrayTree)).toBeNull();
    const boundPatch = setChartSourceArray(sampleChart, '$', rootArrayTree);
    expect(boundPatch?.source).toEqual({
      arrayExpr: '$',
      categoryExpr: '$.region',
      valueExpr: '$.revenue',
    });

    const boundChart: ChartElement = { ...sampleChart, ...boundPatch };
    expect(setChartCategoryExpr(sampleChart, '$.x')).toBeNull();
    expect(setChartCategoryExpr(boundChart, '  ')).toBeNull();
    expect(setChartCategoryExpr(boundChart, '$.region')?.source?.categoryExpr).toBe('$.region');

    expect(setChartValueExpr(sampleChart, '$.y')).toBeNull();
    expect(setChartValueExpr(boundChart, '')).toBeNull();
    expect(setChartValueExpr(boundChart, '$.revenue')?.source?.valueExpr).toBe('$.revenue');

    expect(setChartValueFormat(sampleChart, 'currency:USD')).toBeNull();
    const withFmt = setChartValueFormat(boundChart, 'currency:USD');
    expect(withFmt?.source?.valueFormat).toBe('currency:USD');
    const clearedFmt = setChartValueFormat({ ...boundChart, ...withFmt }, '');
    expect(clearedFmt?.source?.valueFormat).toBeUndefined();
  });

  it('supports canvas drag-to-bind of array fields onto ChartElement', () => {
    const sampleTree = introspect(goldenInvoiceData).root;
    expect(bindElementToPath(sampleChart, 'invoice.total', 'scalar', sampleTree)).toBeNull();
    const patch = bindElementToPath(sampleChart, 'invoice.lineItems', 'array', sampleTree);
    expect(patch).toEqual({
      source: {
        arrayExpr: 'invoice.lineItems',
        categoryExpr: '$.description',
        valueExpr: '$.quantity',
      },
    });
  });
});
