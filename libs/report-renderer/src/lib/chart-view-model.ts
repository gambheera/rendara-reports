/**
 * Pure, dependency-free SVG & vector-PDF chart geometry builder.
 */

import { ptToPx } from '@rendara/report-engine';
import type { ResolvedChart, ResolvedChartPoint } from '@rendara/report-engine';
import type { ChartElement, ChartKind, ChartPalette, FontSpec } from '@rendara/report-schema';

/** Six curated 6-colour palettes keyed by {@link ChartPalette}. */
export const CHART_PALETTE_COLORS: Readonly<Record<ChartPalette, readonly string[]>> = {
  indigo: ['#4F46E5', '#6366F1', '#818CF8', '#A5B4FC', '#312E81', '#4338CA'],
  vibrant: ['#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6'],
  ocean: ['#0284C7', '#0EA5E9', '#38BDF8', '#0369A1', '#06B6D4', '#14B8A6'],
  emerald: ['#059669', '#10B981', '#34D399', '#047857', '#6EE7B7', '#0D9488'],
  amber: ['#D97706', '#F59E0B', '#FBBF24', '#B45309', '#EA580C', '#DC2626'],
  slate: ['#1E293B', '#334155', '#475569', '#64748B', '#94A3B8', '#0F172A'],
};

export interface ChartPoint2D {
  readonly x: number;
  readonly y: number;
}

export interface ChartLinePrimitive {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly stroke: string;
  readonly widthPx: number;
  readonly dashed?: boolean;
}

export interface ChartPathPrimitive {
  readonly d: string;
  readonly fill: string | null;
  readonly fillOpacity?: number;
  readonly stroke?: string;
  readonly strokeWidthPx?: number;
  readonly pdfPolygon?: readonly ChartPoint2D[];
  readonly pdfOpen?: boolean;
}

export interface ChartRectPrimitive {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fill: string;
  readonly rx?: number;
}

export interface ChartCirclePrimitive {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly fill: string;
  readonly stroke?: string;
  readonly strokeWidthPx?: number;
}

export interface ChartTextPrimitive {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly fontFamily: string;
  readonly fontSizePx: number;
  readonly fontWeight: number;
  readonly fill: string;
  readonly anchor: 'start' | 'middle' | 'end';
}

export interface ChartContentView {
  readonly kind: 'chart';
  readonly chartType: ChartKind;
  readonly ariaLabel: string;
  readonly svgWidthPx: number;
  readonly svgHeightPx: number;
  readonly lines: readonly ChartLinePrimitive[];
  readonly paths: readonly ChartPathPrimitive[];
  readonly rects: readonly ChartRectPrimitive[];
  readonly circles: readonly ChartCirclePrimitive[];
  readonly texts: readonly ChartTextPrimitive[];
}

const AXIS_COLOR = '#CBD5E1';
const GRID_COLOR = '#E2E8F0';
const TITLE_COLOR = '#0F172A';
const LABEL_COLOR = '#475569';
const VALUE_COLOR = '#1E293B';

interface PlotCtx {
  readonly element: ChartElement;
  readonly points: readonly ResolvedChartPoint[];
  readonly colors: readonly string[];
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly fontFamily: string;
  readonly labelSizePx: number;
  readonly lines: ChartLinePrimitive[];
  readonly paths: ChartPathPrimitive[];
  readonly rects: ChartRectPrimitive[];
  readonly circles: ChartCirclePrimitive[];
  readonly texts: ChartTextPrimitive[];
}

export function buildChartContent(
  element: ChartElement,
  resolved: ResolvedChart | undefined,
  defaultFont: FontSpec,
  dpi: number,
  widthPx: number,
  heightPx: number,
): ChartContentView {
  const w = Math.max(40, r2(widthPx));
  const h = Math.max(40, r2(heightPx));
  const fontFamily = element.style?.font?.family ?? defaultFont.family;
  const labelSizePx = r2(ptToPx(7.5, dpi));
  const titleSizePx = r2(ptToPx(element.style?.font?.sizePt ?? 10.5, dpi));
  const colors = CHART_PALETTE_COLORS[element.palette ?? 'indigo'];

  const points: readonly ResolvedChartPoint[] = resolved
    ? resolved.points
    : (element.dataPoints ?? [])
        .filter((d) => Number.isFinite(d.value))
        .map((d, i) => ({
          label: d.label || `#${i + 1}`,
          value: d.value,
          formattedValue: fmtNum(d.value),
        }));

  const lines: ChartLinePrimitive[] = [];
  const paths: ChartPathPrimitive[] = [];
  const rects: ChartRectPrimitive[] = [];
  const circles: ChartCirclePrimitive[] = [];
  const texts: ChartTextPrimitive[] = [];

  const titleText = element.title?.trim() ?? '';
  const ariaLabel = titleText
    ? `${titleText} (${element.chartType} chart)`
    : `${element.chartType} chart`;

  let topInset = 10;
  if (titleText.length > 0) {
    addTxt(
      texts,
      10,
      r2(8 + titleSizePx * 0.5),
      titleText,
      fontFamily,
      titleSizePx,
      600,
      element.style?.color ?? TITLE_COLOR,
      'start',
    );
    topInset = Math.round(14 + titleSizePx);
  }

  if (points.length === 0) {
    addTxt(
      texts,
      r2(w / 2),
      r2((topInset + h) / 2),
      'No chart data',
      fontFamily,
      labelSizePx,
      400,
      LABEL_COLOR,
      'middle',
    );
    return {
      kind: 'chart',
      chartType: element.chartType,
      ariaLabel,
      svgWidthPx: w,
      svgHeightPx: h,
      lines,
      paths,
      rects,
      circles,
      texts,
    };
  }

  let bottomInset = 8;
  if (element.showLegend) {
    layoutLegend(
      points,
      colors,
      element.chartType,
      w,
      r2(h - 11),
      fontFamily,
      labelSizePx,
      rects,
      texts,
    );
    bottomInset = 24;
  }

  const ctx: PlotCtx = {
    element,
    points,
    colors,
    top: topInset,
    bottom: Math.max(topInset + 20, h - bottomInset),
    left: 10,
    right: Math.max(30, w - 10),
    fontFamily,
    labelSizePx,
    lines,
    paths,
    rects,
    circles,
    texts,
  };

  if (element.chartType === 'bar') layoutBars(ctx);
  else if (element.chartType === 'horizontalBar') layoutHBars(ctx);
  else if (element.chartType === 'line' || element.chartType === 'area') layoutLineArea(ctx);
  else layoutRadial(ctx);

  return {
    kind: 'chart',
    chartType: element.chartType,
    ariaLabel,
    svgWidthPx: w,
    svgHeightPx: h,
    lines,
    paths,
    rects,
    circles,
    texts,
  };
}

function addTxt(
  texts: ChartTextPrimitive[],
  x: number,
  y: number,
  text: string,
  fontFamily: string,
  fontSizePx: number,
  fontWeight: number,
  fill: string,
  anchor: 'start' | 'middle' | 'end',
): void {
  texts.push({ x, y, text, fontFamily, fontSizePx, fontWeight, fill, anchor });
}

function drawYGrid(
  ctx: PlotCtx,
  plotLeft: number,
  plotRight: number,
  plotTop: number,
  plotBottom: number,
): { minVal: number; span: number; yFor: (v: number) => number; zeroY: number } {
  const { minVal, maxVal } = computeDomain(ctx.points);
  const span = maxVal - minVal || 1;
  const plotH = Math.max(16, plotBottom - plotTop);
  const yFor = (val: number): number => r2(plotBottom - ((val - minVal) / span) * plotH);
  const zeroY = yFor(0);
  const tickFont = r2(ctx.labelSizePx * 0.92);

  for (let i = 0; i <= 4; i += 1) {
    const tv = minVal + (span * i) / 4;
    const ty = yFor(tv);
    if (ctx.element.showGrid && Math.abs(ty - zeroY) > 0.5) {
      ctx.lines.push({
        x1: plotLeft,
        y1: ty,
        x2: plotRight,
        y2: ty,
        stroke: GRID_COLOR,
        widthPx: 1,
        dashed: true,
      });
    }
    addTxt(
      ctx.texts,
      r2(plotLeft - 5),
      ty,
      fmtNum(tv),
      ctx.fontFamily,
      tickFont,
      400,
      LABEL_COLOR,
      'end',
    );
  }
  ctx.lines.push({
    x1: plotLeft,
    y1: plotTop,
    x2: plotLeft,
    y2: plotBottom,
    stroke: AXIS_COLOR,
    widthPx: 1,
  });
  ctx.lines.push({
    x1: plotLeft,
    y1: zeroY,
    x2: plotRight,
    y2: zeroY,
    stroke: AXIS_COLOR,
    widthPx: 1,
  });
  return { minVal, span, yFor, zeroY };
}

function layoutBars(ctx: PlotCtx): void {
  const plotLeft = ctx.left + 34;
  const plotRight = ctx.right - 4;
  const plotTop = ctx.top + (ctx.element.showValues ? 12 : 4);
  const plotBottom = Math.max(plotTop + 16, ctx.bottom - 18);
  const plotW = Math.max(16, plotRight - plotLeft);
  const { yFor, zeroY } = drawYGrid(ctx, plotLeft, plotRight, plotTop, plotBottom);

  const slotW = plotW / ctx.points.length;
  const barW = Math.max(4, Math.min(44, r2(slotW * 0.62)));
  const maxChars = Math.max(3, Math.floor(slotW / (ctx.labelSizePx * 0.56)));
  const valFont = r2(ctx.labelSizePx * 0.92);

  ctx.points.forEach((pt, idx) => {
    const cx = plotLeft + slotW * (idx + 0.5);
    const valY = yFor(pt.value);
    const topY = Math.min(valY, zeroY);
    const barH = Math.max(1.5, r2(Math.abs(zeroY - valY)));
    ctx.rects.push({
      x: r2(cx - barW / 2),
      y: r2(topY),
      width: barW,
      height: barH,
      fill: ctx.colors[idx % ctx.colors.length],
      rx: 2,
    });
    if (ctx.element.showValues) {
      addTxt(
        ctx.texts,
        r2(cx),
        r2(pt.value >= 0 ? topY - 7 : topY + barH + 8),
        pt.formattedValue,
        ctx.fontFamily,
        valFont,
        600,
        VALUE_COLOR,
        'middle',
      );
    }
    addTxt(
      ctx.texts,
      r2(cx),
      r2(plotBottom + 10),
      trunc(pt.label, maxChars),
      ctx.fontFamily,
      ctx.labelSizePx,
      400,
      LABEL_COLOR,
      'middle',
    );
  });
}

function layoutHBars(ctx: PlotCtx): void {
  const plotLeft = ctx.left + 64;
  const plotRight = ctx.right - (ctx.element.showValues ? 38 : 8);
  const plotTop = ctx.top + 4;
  const plotBottom = Math.max(plotTop + 16, ctx.bottom - 16);
  const plotW = Math.max(20, plotRight - plotLeft);
  const plotH = Math.max(16, plotBottom - plotTop);

  const { minVal, maxVal } = computeDomain(ctx.points);
  const span = maxVal - minVal || 1;
  const xFor = (val: number): number => r2(plotLeft + ((val - minVal) / span) * plotW);
  const zeroX = xFor(0);
  const valFont = r2(ctx.labelSizePx * 0.92);

  for (let i = 0; i <= 4; i += 1) {
    const tv = minVal + (span * i) / 4;
    const tx = xFor(tv);
    if (ctx.element.showGrid && Math.abs(tx - zeroX) > 0.5) {
      ctx.lines.push({
        x1: tx,
        y1: plotTop,
        x2: tx,
        y2: plotBottom,
        stroke: GRID_COLOR,
        widthPx: 1,
        dashed: true,
      });
    }
    addTxt(
      ctx.texts,
      tx,
      r2(plotBottom + 9),
      fmtNum(tv),
      ctx.fontFamily,
      valFont,
      400,
      LABEL_COLOR,
      'middle',
    );
  }
  ctx.lines.push({
    x1: zeroX,
    y1: plotTop,
    x2: zeroX,
    y2: plotBottom,
    stroke: AXIS_COLOR,
    widthPx: 1,
  });
  ctx.lines.push({
    x1: plotLeft,
    y1: plotBottom,
    x2: plotRight,
    y2: plotBottom,
    stroke: AXIS_COLOR,
    widthPx: 1,
  });

  const slotH = plotH / ctx.points.length;
  const barH = Math.max(4, Math.min(26, r2(slotH * 0.62)));

  ctx.points.forEach((pt, idx) => {
    const cy = plotTop + slotH * (idx + 0.5);
    const valX = xFor(pt.value);
    const leftX = Math.min(zeroX, valX);
    const barW = Math.max(1.5, r2(Math.abs(valX - zeroX)));
    ctx.rects.push({
      x: r2(leftX),
      y: r2(cy - barH / 2),
      width: barW,
      height: barH,
      fill: ctx.colors[idx % ctx.colors.length],
      rx: 2,
    });
    addTxt(
      ctx.texts,
      r2(plotLeft - 6),
      r2(cy),
      trunc(pt.label, 11),
      ctx.fontFamily,
      ctx.labelSizePx,
      400,
      LABEL_COLOR,
      'end',
    );
    if (ctx.element.showValues) {
      addTxt(
        ctx.texts,
        r2(pt.value >= 0 ? leftX + barW + 5 : leftX - 5),
        r2(cy),
        pt.formattedValue,
        ctx.fontFamily,
        valFont,
        600,
        VALUE_COLOR,
        pt.value >= 0 ? 'start' : 'end',
      );
    }
  });
}

function layoutLineArea(ctx: PlotCtx): void {
  const plotLeft = ctx.left + 34;
  const plotRight = ctx.right - 10;
  const plotTop = ctx.top + (ctx.element.showValues ? 14 : 6);
  const plotBottom = Math.max(plotTop + 16, ctx.bottom - 18);
  const plotW = Math.max(16, plotRight - plotLeft);
  const { yFor, zeroY } = drawYGrid(ctx, plotLeft, plotRight, plotTop, plotBottom);
  const primary = ctx.colors[0];

  const coords: ChartPoint2D[] = ctx.points.map((pt, idx) => ({
    x: r2(
      ctx.points.length === 1
        ? plotLeft + plotW / 2
        : plotLeft + (idx / (ctx.points.length - 1)) * plotW,
    ),
    y: yFor(pt.value),
  }));

  if (ctx.element.chartType === 'area' && coords.length >= 2) {
    const first = coords[0];
    const last = coords[coords.length - 1];
    const poly = [{ x: first.x, y: zeroY }, ...coords, { x: last.x, y: zeroY }];
    const d =
      `M ${first.x} ${zeroY} ` +
      coords.map((c) => `L ${c.x} ${c.y}`).join(' ') +
      ` L ${last.x} ${zeroY} Z`;
    ctx.paths.push({ d, fill: primary, fillOpacity: 0.16, pdfPolygon: poly });
  }
  if (coords.length >= 2) {
    const d = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
    ctx.paths.push({
      d,
      fill: null,
      stroke: primary,
      strokeWidthPx: 2.2,
      pdfPolygon: coords,
      pdfOpen: true,
    });
  }

  const slotW = plotW / Math.max(1, ctx.points.length);
  const maxChars = Math.max(3, Math.floor(slotW / (ctx.labelSizePx * 0.56)));
  const valFont = r2(ctx.labelSizePx * 0.92);

  coords.forEach((c, idx) => {
    const pt = ctx.points[idx];
    ctx.circles.push({
      cx: c.x,
      cy: c.y,
      r: 3.5,
      fill: '#ffffff',
      stroke: primary,
      strokeWidthPx: 2,
    });
    if (ctx.element.showValues) {
      addTxt(
        ctx.texts,
        c.x,
        r2(c.y - 9),
        pt.formattedValue,
        ctx.fontFamily,
        valFont,
        600,
        VALUE_COLOR,
        'middle',
      );
    }
    addTxt(
      ctx.texts,
      c.x,
      r2(plotBottom + 10),
      trunc(pt.label, maxChars),
      ctx.fontFamily,
      ctx.labelSizePx,
      400,
      LABEL_COLOR,
      'middle',
    );
  });
}

function layoutRadial(ctx: PlotCtx): void {
  const positive = ctx.points.map((p) => Math.max(0, p.value));
  const total = positive.reduce((s, v) => s + v, 0);
  const cx = r2((ctx.left + ctx.right) / 2);
  const cy = r2((ctx.top + ctx.bottom) / 2);

  if (total <= 0) {
    addTxt(
      ctx.texts,
      cx,
      cy,
      'No positive values',
      ctx.fontFamily,
      ctx.labelSizePx,
      400,
      LABEL_COLOR,
      'middle',
    );
    return;
  }

  const outerR = Math.max(
    14,
    r2(
      Math.min(ctx.right - ctx.left, ctx.bottom - ctx.top) / 2 - (ctx.element.showValues ? 18 : 6),
    ),
  );
  const innerR = ctx.element.chartType === 'donut' ? r2(outerR * 0.56) : 0;
  const nonZero = positive.filter((v) => v > 0).length;
  const valFont = r2(ctx.labelSizePx * 0.9);
  let cursor = -Math.PI / 2;

  ctx.points.forEach((pt, idx) => {
    const val = positive[idx];
    if (val <= 0) return;
    const start = cursor;
    const end = cursor + (val / total) * Math.PI * 2;
    cursor = end;

    const d =
      nonZero === 1
        ? fullRingPath(cx, cy, outerR, innerR)
        : sectorPath(cx, cy, outerR, innerR, start, end);
    ctx.paths.push({
      d,
      fill: ctx.colors[idx % ctx.colors.length],
      stroke: '#ffffff',
      strokeWidthPx: nonZero > 1 ? 1.5 : 0,
      pdfPolygon: sampleSector(cx, cy, outerR, innerR, start, end),
    });

    if (ctx.element.showValues) {
      const mid = (start + end) / 2;
      const cos = Math.cos(mid);
      const anchor = cos > 0.25 ? 'start' : cos < -0.25 ? 'end' : 'middle';
      addTxt(
        ctx.texts,
        r2(cx + cos * (outerR + 10)),
        r2(cy + Math.sin(mid) * (outerR + 10)),
        pt.formattedValue,
        ctx.fontFamily,
        valFont,
        600,
        VALUE_COLOR,
        anchor,
      );
    }
  });

  if (ctx.element.chartType === 'donut' && innerR >= 16) {
    addTxt(
      ctx.texts,
      cx,
      cy,
      fmtNum(total),
      ctx.fontFamily,
      r2(ctx.labelSizePx * 1.15),
      700,
      TITLE_COLOR,
      'middle',
    );
  }
}

function layoutLegend(
  points: readonly ResolvedChartPoint[],
  colors: readonly string[],
  chartType: ChartKind,
  svgWidthPx: number,
  legendY: number,
  fontFamily: string,
  labelSizePx: number,
  rects: ChartRectPrimitive[],
  texts: ChartTextPrimitive[],
): void {
  const single = chartType === 'line' || chartType === 'area';
  const count = Math.min(points.length, 6);
  const itemW = Math.min(100, Math.max(40, svgWidthPx - 20) / Math.max(1, count));
  const startX = r2((svgWidthPx - itemW * count) / 2);
  const maxChars = Math.max(3, Math.floor((itemW - 14) / (labelSizePx * 0.56)));
  const lgFont = r2(labelSizePx * 0.92);

  for (let i = 0; i < count; i += 1) {
    const ix = r2(startX + i * itemW);
    rects.push({
      x: ix,
      y: r2(legendY - 4),
      width: 8,
      height: 8,
      fill: single ? colors[0] : colors[i % colors.length],
      rx: 2,
    });
    addTxt(
      texts,
      r2(ix + 11),
      legendY,
      trunc(points[i].label, maxChars),
      fontFamily,
      lgFont,
      400,
      LABEL_COLOR,
      'start',
    );
  }
}

function sectorPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  a0: number,
  a1: number,
): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const ox0 = r2(cx + Math.cos(a0) * outerR);
  const oy0 = r2(cy + Math.sin(a0) * outerR);
  const ox1 = r2(cx + Math.cos(a1) * outerR);
  const oy1 = r2(cy + Math.sin(a1) * outerR);
  if (innerR <= 0)
    return `M ${cx} ${cy} L ${ox0} ${oy0} A ${outerR} ${outerR} 0 ${large} 1 ${ox1} ${oy1} Z`;
  const ix0 = r2(cx + Math.cos(a0) * innerR);
  const iy0 = r2(cy + Math.sin(a0) * innerR);
  const ix1 = r2(cx + Math.cos(a1) * innerR);
  const iy1 = r2(cy + Math.sin(a1) * innerR);
  return `M ${ox0} ${oy0} A ${outerR} ${outerR} 0 ${large} 1 ${ox1} ${oy1} L ${ix1} ${iy1} A ${innerR} ${innerR} 0 ${large} 0 ${ix0} ${iy0} Z`;
}

function fullRingPath(cx: number, cy: number, outerR: number, innerR: number): string {
  const outer = `M ${cx} ${r2(cy - outerR)} A ${outerR} ${outerR} 0 1 1 ${cx} ${r2(cy + outerR)} A ${outerR} ${outerR} 0 1 1 ${cx} ${r2(cy - outerR)} Z`;
  if (innerR <= 0) return outer;
  return `${outer} M ${cx} ${r2(cy - innerR)} A ${innerR} ${innerR} 0 1 0 ${cx} ${r2(cy + innerR)} A ${innerR} ${innerR} 0 1 0 ${cx} ${r2(cy - innerR)} Z`;
}

function sampleSector(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  a0: number,
  a1: number,
): ChartPoint2D[] {
  const steps = Math.max(8, Math.ceil(((a1 - a0) / (Math.PI * 2)) * 36));
  const pts: ChartPoint2D[] = innerR <= 0 ? [{ x: cx, y: cy }] : [];
  for (let i = 0; i <= steps; i += 1) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push({ x: r2(cx + Math.cos(a) * outerR), y: r2(cy + Math.sin(a) * outerR) });
  }
  if (innerR > 0) {
    for (let i = steps; i >= 0; i -= 1) {
      const a = a0 + ((a1 - a0) * i) / steps;
      pts.push({ x: r2(cx + Math.cos(a) * innerR), y: r2(cy + Math.sin(a) * innerR) });
    }
  }
  return pts;
}

function computeDomain(points: readonly ResolvedChartPoint[]): { minVal: number; maxVal: number } {
  let min = 0;
  let max = 0;
  for (const p of points) {
    if (p.value < min) min = p.value;
    if (p.value > max) max = p.value;
  }
  if (min === 0 && max === 0) return { minVal: 0, maxVal: 10 };
  return { minVal: min < 0 ? -niceCeil(Math.abs(min)) : 0, maxVal: max > 0 ? niceCeil(max) : 0 };
}

function niceCeil(v: number): number {
  if (v <= 0) return 10;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
}

function fmtNum(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${Math.round((v / 1_000_000) * 10) / 10}M`;
  if (abs >= 10_000) return `${Math.round((v / 1_000) * 10) / 10}k`;
  return Number.isInteger(v) ? String(v) : String(r2(v));
}

function trunc(t: string, max: number): string {
  return t.length <= max ? t : max <= 2 ? t.slice(0, max) : `${t.slice(0, max - 1)}…`;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}
