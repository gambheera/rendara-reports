import { mmToPx } from '@rendara/report-engine';
import type { MarginsMm } from '@rendara/report-schema';
import type { PageSizeMm } from './drag-create';

/**
 * Pure, framework-agnostic geometry and clamping helpers for interactive page-margin
 * resizing on the Designer canvas. Keeps `MarginsMm` non-negative and leaves at least
 * {@link MIN_CONTENT_SPAN_MM} of printable width/height so every drag produces a
 * schema-valid {@link Page} (`validatePageSettings`).
 */

/** Which of the four page margins is being inspected or resized. */
export type MarginSide = 'top' | 'right' | 'bottom' | 'left';

/** Ordered list of all four margin sides, for template iteration. */
export const MARGIN_SIDES: readonly MarginSide[] = ['top', 'right', 'bottom', 'left'];

/** Minimum printable content span (mm) preserved between opposite margins. */
export const MIN_CONTENT_SPAN_MM = 20;

/** Rounds a millimetre measure to 0.1 mm precision. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Human-readable label for a margin side (used for ARIA labels and live badges). */
export function marginSideLabel(side: MarginSide): string {
  switch (side) {
    case 'top':
      return 'Top margin';
    case 'right':
      return 'Right margin';
    case 'bottom':
      return 'Bottom margin';
    case 'left':
      return 'Left margin';
  }
}

/**
 * Maximum legal millimetre value for `side` given the opposite margin and resolved
 * sheet dimensions, preserving at least {@link MIN_CONTENT_SPAN_MM} of printable area.
 */
export function maxMarginMm(side: MarginSide, margins: MarginsMm, pageMm: PageSizeMm): number {
  switch (side) {
    case 'top':
      return Math.max(0, round1(pageMm.heightMm - margins.bottom - MIN_CONTENT_SPAN_MM));
    case 'bottom':
      return Math.max(0, round1(pageMm.heightMm - margins.top - MIN_CONTENT_SPAN_MM));
    case 'left':
      return Math.max(0, round1(pageMm.widthMm - margins.right - MIN_CONTENT_SPAN_MM));
    case 'right':
      return Math.max(0, round1(pageMm.widthMm - margins.left - MIN_CONTENT_SPAN_MM));
  }
}

/**
 * Quantises (`1 mm` when `snap` is true, else `0.1 mm`) and clamps `rawMm` into
 * `[0, maxMarginMm(side, margins, pageMm)]`. Non-finite inputs return the existing
 * margin unchanged.
 */
export function clampMarginMm(
  side: MarginSide,
  rawMm: number,
  margins: MarginsMm,
  pageMm: PageSizeMm,
  snap: boolean,
): number {
  if (!Number.isFinite(rawMm)) {
    return margins[side];
  }
  const quantised = snap ? Math.round(rawMm) : round1(rawMm);
  const hi = maxMarginMm(side, margins, pageMm);
  return round1(Math.min(hi, Math.max(0, quantised)));
}

/**
 * Computes updated {@link MarginsMm} when `side`'s guide is dragged to `pointMm`
 * (page-absolute millimetres measured from the sheet's top-left corner).
 */
export function marginFromPagePointMm(
  side: MarginSide,
  pointMm: { readonly xMm: number; readonly yMm: number },
  margins: MarginsMm,
  pageMm: PageSizeMm,
  snap: boolean,
): MarginsMm {
  let rawMm: number;
  switch (side) {
    case 'top':
      rawMm = pointMm.yMm;
      break;
    case 'bottom':
      rawMm = pageMm.heightMm - pointMm.yMm;
      break;
    case 'left':
      rawMm = pointMm.xMm;
      break;
    case 'right':
      rawMm = pageMm.widthMm - pointMm.xMm;
      break;
  }
  const next = clampMarginMm(side, rawMm, margins, pageMm, snap);
  return next === margins[side] ? margins : { ...margins, [side]: next };
}

/**
 * Nudges `side` from a keyboard arrow press (`±1 mm`, or `±5 mm` with `Shift`),
 * matching the visual direction of the guide on screen:
 *  - `top`: `ArrowDown` grows margin, `ArrowUp` shrinks it;
 *  - `bottom`: `ArrowUp` grows margin (moves guide up), `ArrowDown` shrinks it;
 *  - `left`: `ArrowRight` grows margin, `ArrowLeft` shrinks it;
 *  - `right`: `ArrowLeft` grows margin (moves guide left), `ArrowRight` shrinks it.
 * Returns `null` for unrelated keys.
 */
export function nudgeMarginByKey(
  side: MarginSide,
  key: string,
  shiftKey: boolean,
  margins: MarginsMm,
  pageMm: PageSizeMm,
): MarginsMm | null {
  const step = shiftKey ? 5 : 1;
  let delta = 0;
  if (side === 'top' || side === 'bottom') {
    if (key === 'ArrowDown') delta = side === 'top' ? step : -step;
    else if (key === 'ArrowUp') delta = side === 'top' ? -step : step;
    else return null;
  } else {
    if (key === 'ArrowRight') delta = side === 'left' ? step : -step;
    else if (key === 'ArrowLeft') delta = side === 'left' ? -step : step;
    else return null;
  }
  const next = clampMarginMm(side, margins[side] + delta, margins, pageMm, false);
  return { ...margins, [side]: next };
}

/** Sheet-relative pixel offsets (from left / top of page 1) for each margin guide. */
export interface MarginGuidePositionsPx {
  readonly topPx: number;
  readonly rightXpx: number;
  readonly bottomYpx: number;
  readonly leftPx: number;
}

/** Converts `margins` (mm) into scaled sheet-relative pixel positions at `zoom`. */
export function marginGuidePositionsPx(
  margins: MarginsMm,
  pageMm: PageSizeMm,
  zoom: number,
): MarginGuidePositionsPx {
  return {
    topPx: mmToPx(margins.top) * zoom,
    rightXpx: mmToPx(Math.max(0, pageMm.widthMm - margins.right)) * zoom,
    bottomYpx: mmToPx(Math.max(0, pageMm.heightMm - margins.bottom)) * zoom,
    leftPx: mmToPx(margins.left) * zoom,
  };
}
