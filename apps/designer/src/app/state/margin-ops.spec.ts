import { describe, expect, it } from 'vitest';
import { mmToPx } from '@rendara/report-engine';
import { DEFAULT_MARGINS_MM, resolvePage, validatePageSettings } from '@rendara/report-schema';
import {
  MARGIN_SIDES,
  MIN_CONTENT_SPAN_MM,
  clampMarginMm,
  marginFromPagePointMm,
  marginGuidePositionsPx,
  marginSideLabel,
  maxMarginMm,
  nudgeMarginByKey,
} from './margin-ops';

const A4 = { widthMm: 210, heightMm: 297 } as const;

describe('marginSideLabel & maxMarginMm', () => {
  it('names all four sides and computes max bounds preserving MIN_CONTENT_SPAN_MM', () => {
    expect(MARGIN_SIDES.map(marginSideLabel)).toEqual([
      'Top margin',
      'Right margin',
      'Bottom margin',
      'Left margin',
    ]);
    // A4 (210 × 297) with defaults (top 20, right 15, bottom 20, left 15):
    expect(maxMarginMm('top', DEFAULT_MARGINS_MM, A4)).toBe(297 - 20 - MIN_CONTENT_SPAN_MM);
    expect(maxMarginMm('bottom', DEFAULT_MARGINS_MM, A4)).toBe(297 - 20 - MIN_CONTENT_SPAN_MM);
    expect(maxMarginMm('left', DEFAULT_MARGINS_MM, A4)).toBe(210 - 15 - MIN_CONTENT_SPAN_MM);
    expect(maxMarginMm('right', DEFAULT_MARGINS_MM, A4)).toBe(210 - 15 - MIN_CONTENT_SPAN_MM);
  });
});

describe('clampMarginMm', () => {
  it('snaps to 1 mm when snap is true and 0.1 mm when snap is false', () => {
    expect(clampMarginMm('top', 24.6, DEFAULT_MARGINS_MM, A4, true)).toBe(25);
    expect(clampMarginMm('top', 24.64, DEFAULT_MARGINS_MM, A4, false)).toBe(24.6);
  });

  it('clamps negatives to 0, upper-bounds to maxMarginMm, and ignores NaN', () => {
    expect(clampMarginMm('left', -12, DEFAULT_MARGINS_MM, A4, false)).toBe(0);
    expect(clampMarginMm('left', 999, DEFAULT_MARGINS_MM, A4, false)).toBe(175);
    expect(clampMarginMm('right', Number.NaN, DEFAULT_MARGINS_MM, A4, true)).toBe(
      DEFAULT_MARGINS_MM.right,
    );
  });

  it('always produces schema-valid page settings even at extreme drags', () => {
    for (const side of MARGIN_SIDES) {
      for (const raw of [-50, 0, 32.5, 500]) {
        const next = clampMarginMm(side, raw, DEFAULT_MARGINS_MM, A4, false);
        const page = resolvePage({ marginsMm: { ...DEFAULT_MARGINS_MM, [side]: next } });
        expect(validatePageSettings(page)).toEqual([]);
      }
    }
  });
});

describe('marginFromPagePointMm', () => {
  it('maps sheet coordinates to each side and preserves object identity on no-op', () => {
    expect(
      marginFromPagePointMm('top', { xMm: 50, yMm: 30 }, DEFAULT_MARGINS_MM, A4, true),
    ).toEqual({ ...DEFAULT_MARGINS_MM, top: 30 });
    expect(
      marginFromPagePointMm('bottom', { xMm: 50, yMm: 267 }, DEFAULT_MARGINS_MM, A4, true),
    ).toEqual({ ...DEFAULT_MARGINS_MM, bottom: 30 });
    expect(
      marginFromPagePointMm('left', { xMm: 25, yMm: 50 }, DEFAULT_MARGINS_MM, A4, true),
    ).toEqual({ ...DEFAULT_MARGINS_MM, left: 25 });
    expect(
      marginFromPagePointMm('right', { xMm: 185, yMm: 50 }, DEFAULT_MARGINS_MM, A4, true),
    ).toEqual({ ...DEFAULT_MARGINS_MM, right: 25 });

    // Unchanged value returns the exact same reference.
    expect(marginFromPagePointMm('top', { xMm: 0, yMm: 20 }, DEFAULT_MARGINS_MM, A4, true)).toBe(
      DEFAULT_MARGINS_MM,
    );
  });
});

describe('nudgeMarginByKey', () => {
  it('nudges top/bottom with ArrowDown/ArrowUp and left/right with ArrowRight/ArrowLeft', () => {
    expect(nudgeMarginByKey('top', 'ArrowDown', false, DEFAULT_MARGINS_MM, A4)?.top).toBe(21);
    expect(nudgeMarginByKey('top', 'ArrowUp', true, DEFAULT_MARGINS_MM, A4)?.top).toBe(15);

    // Bottom guide moves up to increase bottom margin, down to decrease it.
    expect(nudgeMarginByKey('bottom', 'ArrowUp', false, DEFAULT_MARGINS_MM, A4)?.bottom).toBe(21);
    expect(nudgeMarginByKey('bottom', 'ArrowDown', true, DEFAULT_MARGINS_MM, A4)?.bottom).toBe(15);

    expect(nudgeMarginByKey('left', 'ArrowRight', false, DEFAULT_MARGINS_MM, A4)?.left).toBe(16);
    expect(nudgeMarginByKey('left', 'ArrowLeft', true, DEFAULT_MARGINS_MM, A4)?.left).toBe(10);

    // Right guide moves left to increase right margin, right to decrease it.
    expect(nudgeMarginByKey('right', 'ArrowLeft', false, DEFAULT_MARGINS_MM, A4)?.right).toBe(16);
    expect(nudgeMarginByKey('right', 'ArrowRight', true, DEFAULT_MARGINS_MM, A4)?.right).toBe(10);
  });

  it('returns null for unrelated keys', () => {
    expect(nudgeMarginByKey('top', 'ArrowLeft', false, DEFAULT_MARGINS_MM, A4)).toBeNull();
    expect(nudgeMarginByKey('left', 'ArrowUp', false, DEFAULT_MARGINS_MM, A4)).toBeNull();
    expect(nudgeMarginByKey('right', 'Enter', false, DEFAULT_MARGINS_MM, A4)).toBeNull();
  });
});

describe('marginGuidePositionsPx', () => {
  it('converts mm margins into zoomed sheet pixel coordinates', () => {
    const pos = marginGuidePositionsPx(DEFAULT_MARGINS_MM, A4, 0.5);
    expect(pos.topPx).toBeCloseTo(mmToPx(20) * 0.5);
    expect(pos.leftPx).toBeCloseTo(mmToPx(15) * 0.5);
    expect(pos.rightXpx).toBeCloseTo(mmToPx(210 - 15) * 0.5);
    expect(pos.bottomYpx).toBeCloseTo(mmToPx(297 - 20) * 0.5);
  });
});
