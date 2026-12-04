/**
 * Pure, framework-agnostic state operations for {@link ChartElement} authoring
 * in the Report Designer's Properties panel and drag-to-bind workflow.
 */

import type { FieldNode } from '@rendara/report-engine';
import type {
  ChartDataSource,
  ChartDatum,
  ChartElement,
  ChartKind,
  ChartPalette,
} from '@rendara/report-schema';
import { collectArrayPaths, collectRowFieldPaths } from './table-binding-ops';

export interface ChartTypeOption {
  readonly value: ChartKind;
  readonly label: string;
}

export interface ChartPaletteOption {
  readonly value: ChartPalette;
  readonly label: string;
  readonly swatch: string;
}

export const CHART_TYPE_OPTIONS: readonly ChartTypeOption[] = [
  { value: 'bar', label: 'Bar (Vertical)' },
  { value: 'horizontalBar', label: 'Bar (Horizontal)' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'pie', label: 'Pie' },
  { value: 'donut', label: 'Donut' },
];

export const CHART_PALETTE_OPTIONS: readonly ChartPaletteOption[] = [
  { value: 'indigo', label: 'Indigo', swatch: '#4F46E5' },
  { value: 'vibrant', label: 'Vibrant', swatch: '#0EA5E9' },
  { value: 'ocean', label: 'Ocean', swatch: '#0284C7' },
  { value: 'emerald', label: 'Emerald', swatch: '#059669' },
  { value: 'amber', label: 'Amber', swatch: '#D97706' },
  { value: 'slate', label: 'Slate', swatch: '#334155' },
];

export const DEFAULT_CHART_POINTS: readonly ChartDatum[] = [
  { label: 'Q1', value: 42 },
  { label: 'Q2', value: 68 },
  { label: 'Q3', value: 54 },
  { label: 'Q4', value: 89 },
];

export function setChartType(_chart: ChartElement, chartType: ChartKind): Partial<ChartElement> {
  return { chartType };
}

export function setChartTitle(_chart: ChartElement, title: string): Partial<ChartElement> {
  return { title };
}

export function setChartPalette(
  _chart: ChartElement,
  palette: ChartPalette,
): Partial<ChartElement> {
  return { palette };
}

export function setChartShowLegend(
  _chart: ChartElement,
  showLegend: boolean,
): Partial<ChartElement> {
  return { showLegend };
}

export function setChartShowValues(
  _chart: ChartElement,
  showValues: boolean,
): Partial<ChartElement> {
  return { showValues };
}

export function setChartShowGrid(_chart: ChartElement, showGrid: boolean): Partial<ChartElement> {
  return { showGrid };
}

export function addChartDatum(chart: ChartElement): Partial<ChartElement> {
  const current = chart.dataPoints ?? [];
  const nextIndex = current.length + 1;
  return {
    dataPoints: [...current, { label: `Item ${nextIndex}`, value: 50 }],
  };
}

export function updateChartDatumLabel(
  chart: ChartElement,
  index: number,
  label: string,
): Partial<ChartElement> | null {
  const current = chart.dataPoints ?? [];
  if (index < 0 || index >= current.length) {
    return null;
  }
  return {
    dataPoints: current.map((d, i) => (i === index ? { ...d, label } : d)),
  };
}

export function updateChartDatumValue(
  chart: ChartElement,
  index: number,
  value: number,
): Partial<ChartElement> | null {
  if (!Number.isFinite(value)) {
    return null;
  }
  const current = chart.dataPoints ?? [];
  if (index < 0 || index >= current.length) {
    return null;
  }
  return {
    dataPoints: current.map((d, i) => (i === index ? { ...d, value } : d)),
  };
}

export function removeChartDatum(chart: ChartElement, index: number): Partial<ChartElement> | null {
  const current = chart.dataPoints ?? [];
  if (index < 0 || index >= current.length) {
    return null;
  }
  // Schema semantic validation requires at least one of non-empty dataPoints or source.
  if (current.length <= 1 && !chart.source) {
    return null;
  }
  return {
    dataPoints: current.filter((_, i) => i !== index),
  };
}

/**
 * Switches a chart between inline static `dataPoints` and dynamic JSON `source` binding.
 */
export function setChartDataMode(
  chart: ChartElement,
  mode: 'static' | 'bound',
  sampleRoot?: FieldNode | null,
): Partial<ChartElement> {
  if (mode === 'static') {
    const fallbackPoints =
      chart.dataPoints && chart.dataPoints.length > 0 ? chart.dataPoints : DEFAULT_CHART_POINTS;
    return {
      source: undefined,
      dataPoints: fallbackPoints,
    };
  }

  if (chart.source) {
    return { source: chart.source };
  }

  const arrays = sampleRoot ? collectArrayPaths(sampleRoot) : [];
  const arrayExpr = arrays[0] ?? 'items';
  const inferred = inferChartSourceFields(sampleRoot, arrayExpr);
  return {
    source: {
      arrayExpr,
      categoryExpr: inferred.categoryExpr,
      valueExpr: inferred.valueExpr,
    },
  };
}

export function setChartSourceArray(
  chart: ChartElement,
  arrayExpr: string,
  sampleRoot?: FieldNode | null,
): Partial<ChartElement> | null {
  const trimmed = arrayExpr.trim();
  if (!trimmed) {
    return null;
  }
  const inferred = inferChartSourceFields(sampleRoot, trimmed);
  const prev = chart.source;
  const rowPaths = sampleRoot ? collectRowFieldPaths(sampleRoot, trimmed) : [];
  const keepCat =
    prev?.categoryExpr && (rowPaths.length === 0 || rowPaths.includes(prev.categoryExpr));
  const keepVal = prev?.valueExpr && (rowPaths.length === 0 || rowPaths.includes(prev.valueExpr));

  const nextSource: ChartDataSource = {
    arrayExpr: trimmed,
    categoryExpr: keepCat ? prev.categoryExpr : inferred.categoryExpr,
    valueExpr: keepVal ? prev.valueExpr : inferred.valueExpr,
    ...(prev?.valueFormat ? { valueFormat: prev.valueFormat } : {}),
  };
  return { source: nextSource };
}

export function setChartCategoryExpr(
  chart: ChartElement,
  categoryExpr: string,
): Partial<ChartElement> | null {
  const trimmed = categoryExpr.trim();
  if (!trimmed || !chart.source) {
    return null;
  }
  return { source: { ...chart.source, categoryExpr: trimmed } };
}

export function setChartValueExpr(
  chart: ChartElement,
  valueExpr: string,
): Partial<ChartElement> | null {
  const trimmed = valueExpr.trim();
  if (!trimmed || !chart.source) {
    return null;
  }
  return { source: { ...chart.source, valueExpr: trimmed } };
}

export function setChartValueFormat(
  chart: ChartElement,
  format: string | null,
): Partial<ChartElement> | null {
  if (!chart.source) {
    return null;
  }
  const token = format === null ? '' : format.trim();
  if (token === '') {
    const next: Omit<ChartDataSource, 'valueFormat'> & { valueFormat?: string | null } = {
      ...chart.source,
    };
    delete next.valueFormat;
    return { source: next };
  }
  return { source: { ...chart.source, valueFormat: token } };
}

/**
 * Picks sensible starter `categoryExpr` (first string row field) and `valueExpr`
 * (first number row field) from introspected sample data when available.
 */
export function inferChartSourceFields(
  sampleRoot: FieldNode | null | undefined,
  arrayExpr: string,
): { readonly categoryExpr: string; readonly valueExpr: string } {
  if (!sampleRoot) {
    return { categoryExpr: '$.label', valueExpr: '$.value' };
  }
  const arrayNode = findArrayByExpr(sampleRoot, arrayExpr);
  if (!arrayNode) {
    return { categoryExpr: '$.label', valueExpr: '$.value' };
  }
  let categoryExpr: string | undefined;
  let valueExpr: string | undefined;
  const walk = (node: FieldNode): void => {
    if (node.rowPath && node.name !== '[]') {
      if (!categoryExpr && node.kind === 'scalar' && node.scalarType === 'string') {
        categoryExpr = node.rowPath;
      }
      if (!valueExpr && node.kind === 'scalar' && node.scalarType === 'number') {
        valueExpr = node.rowPath;
      }
    }
    for (const child of node.children ?? []) {
      walk(child);
    }
  };
  for (const child of arrayNode.children ?? []) {
    walk(child);
  }
  const allRows = collectRowFieldPaths(sampleRoot, arrayExpr);
  return {
    categoryExpr: categoryExpr ?? allRows[0] ?? '$.label',
    valueExpr: valueExpr ?? allRows[1] ?? allRows[0] ?? '$.value',
  };
}

function findArrayByExpr(root: FieldNode, arrayExpr: string): FieldNode | undefined {
  if (
    root.kind === 'array' &&
    (root.path === arrayExpr || (arrayExpr === '$' && root.path === ''))
  ) {
    return root;
  }
  for (const child of root.children ?? []) {
    const found = findArrayByExpr(child, arrayExpr);
    if (found) {
      return found;
    }
  }
  return undefined;
}
