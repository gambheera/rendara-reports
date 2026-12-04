import { describe, expect, it } from 'vitest';
import {
  validateElement,
  type ElementStyle,
  type Frame,
  type TemplateElement,
  type TextElement,
} from '@rendara/report-schema';
import {
  ALL_FONT_FAMILIES,
  BORDER_PLACEMENT_OPTIONS,
  DEFAULT_FILL_COLOR,
  DEFAULT_IMAGE_FIT,
  DEFAULT_TEXT_BORDER_COLOR,
  DEFAULT_TEXT_BORDER_WIDTH_MM,
  DEFAULT_TEXT_COLOR,
  DEFAULT_TEXT_FILL_COLOR,
  FONT_FAMILY_GROUPS,
  FONT_WEIGHT_OPTIONS,
  MAX_IMAGE_UPLOAD_BYTES,
  TEXT_COLOR_SWATCHES,
  TEXT_TYPE_PRESETS,
  applyTextTypePreset,
  detectTextType,
  effectiveFill,
  effectiveFont,
  effectiveFontWeightValue,
  effectiveImageFit,
  effectivePadding,
  effectiveStroke,
  effectiveTextAlign,
  effectiveTextBorder,
  effectiveTextColor,
  imageUploadError,
  isBoldWeight,
  isItalicFont,
  optionValueToFontWeight,
  patchFrameField,
  patchStrokeWidth,
  roundMm,
  setShapeFill,
  setShapeStroke,
  setTextBorder,
  setTextColor,
  setTextFont,
  setTextHorizontalAlign,
  setTextItalic,
  setTextPaddingSide,
  setTextVerticalAlign,
} from './element-props';

const FRAME: Frame = { xMm: 15, yMm: 30, wMm: 40, hMm: 10 };
const DEFAULT_FONT = { family: 'Inter', sizePt: 10 } as const;

function textElement(overrides: Partial<TemplateElement> = {}): TemplateElement {
  return {
    id: 'el_1',
    type: 'text',
    frame: FRAME,
    z: 1,
    text: 'Hello',
    ...overrides,
  } as TemplateElement;
}

describe('roundMm', () => {
  it('rounds to 0.1 mm', () => {
    expect(roundMm(12.34)).toBe(12.3);
    expect(roundMm(12.36)).toBe(12.4);
    expect(roundMm(20)).toBe(20);
  });
});

describe('patchFrameField', () => {
  it('sets x/y to a rounded value, allowing negatives', () => {
    expect(patchFrameField(FRAME, 'xMm', 22.34)).toEqual({ ...FRAME, xMm: 22.3 });
    expect(patchFrameField(FRAME, 'yMm', -5)).toEqual({ ...FRAME, yMm: -5 });
  });

  it('sets width only when positive', () => {
    expect(patchFrameField(FRAME, 'wMm', 80)).toEqual({ ...FRAME, wMm: 80 });
    expect(patchFrameField(FRAME, 'wMm', 0)).toBeNull();
    expect(patchFrameField(FRAME, 'wMm', -3)).toBeNull();
  });

  it('sets height only when non-negative', () => {
    expect(patchFrameField(FRAME, 'hMm', 0)).toEqual({ ...FRAME, hMm: 0 });
    expect(patchFrameField(FRAME, 'hMm', 12.5)).toEqual({ ...FRAME, hMm: 12.5 });
    expect(patchFrameField(FRAME, 'hMm', -1)).toBeNull();
  });

  it('never edits a growing (null-height) element through hMm', () => {
    const growing: Frame = { ...FRAME, hMm: null };
    expect(patchFrameField(growing, 'hMm', 20)).toBeNull();
  });

  it('rejects a non-finite (blank) value for any field', () => {
    expect(patchFrameField(FRAME, 'xMm', Number.NaN)).toBeNull();
    expect(patchFrameField(FRAME, 'wMm', Number.NaN)).toBeNull();
  });

  it('does not mutate the input frame', () => {
    const copy = { ...FRAME };
    patchFrameField(FRAME, 'xMm', 99);
    expect(FRAME).toEqual(copy);
  });
});

describe('setTextFont', () => {
  it('creates a font when the style has none', () => {
    expect(setTextFont(undefined, { sizePt: 24 })).toEqual({ font: { sizePt: 24 } });
  });

  it('merges into an existing font without dropping sibling fields', () => {
    const style = { color: '#111', font: { family: 'Inter', weight: 'bold' as const } };
    expect(setTextFont(style, { sizePt: 18 })).toEqual({
      color: '#111',
      font: { family: 'Inter', weight: 'bold', sizePt: 18 },
    });
  });

  it('does not mutate the input style', () => {
    const style = { font: { sizePt: 10 } };
    setTextFont(style, { sizePt: 20 });
    expect(style).toEqual({ font: { sizePt: 10 } });
  });
});

describe('effectiveFont', () => {
  it('falls back to the document default when unstyled', () => {
    expect(effectiveFont(textElement(), DEFAULT_FONT)).toEqual({
      family: 'Inter',
      sizePt: 10,
      bold: false,
    });
  });

  it('reads element overrides over the default', () => {
    const el = textElement({ style: { font: { family: 'Georgia', sizePt: 24, weight: 'bold' } } });
    expect(effectiveFont(el, DEFAULT_FONT)).toEqual({ family: 'Georgia', sizePt: 24, bold: true });
  });
});

describe('setShapeStroke', () => {
  it('creates a stroke when the style has none', () => {
    expect(setShapeStroke(undefined, { color: '#FF0000' })).toEqual({
      stroke: { color: '#FF0000' },
    });
  });

  it('merges into an existing stroke without dropping sibling fields', () => {
    const style: ElementStyle = { fill: '#EEE', stroke: { widthMm: 0.5, style: 'solid' } };
    expect(setShapeStroke(style, { color: '#123456' })).toEqual({
      fill: '#EEE',
      stroke: { widthMm: 0.5, style: 'solid', color: '#123456' },
    });
  });

  it('does not mutate the input style', () => {
    const style: ElementStyle = { stroke: { widthMm: 1 } };
    setShapeStroke(style, { widthMm: 2 });
    expect(style).toEqual({ stroke: { widthMm: 1 } });
  });
});

describe('setShapeFill', () => {
  it('sets the fill colour, preserving other style fields', () => {
    const style: ElementStyle = { stroke: { color: '#000' } };
    expect(setShapeFill(style, '#ABCDEF')).toEqual({
      stroke: { color: '#000' },
      fill: '#ABCDEF',
    });
  });

  it('omits the fill key entirely when cleared (no `fill: undefined`)', () => {
    const style: ElementStyle = { fill: '#ABCDEF', stroke: { color: '#000' } };
    const cleared = setShapeFill(style, undefined);
    expect(cleared).toEqual({ stroke: { color: '#000' } });
    expect('fill' in cleared).toBe(false);
  });

  it('is a safe no-op shape when clearing an already-fill-less style', () => {
    expect(setShapeFill(undefined, undefined)).toEqual({});
  });

  it('does not mutate the input style', () => {
    const style: ElementStyle = { fill: '#FFF' };
    setShapeFill(style, '#000');
    expect(style).toEqual({ fill: '#FFF' });
  });
});

describe('patchStrokeWidth', () => {
  it('rounds a non-negative width to 0.1 mm', () => {
    expect(patchStrokeWidth(0.74)).toBe(0.7);
    expect(patchStrokeWidth(0)).toBe(0);
  });

  it('rejects a negative or non-finite width', () => {
    expect(patchStrokeWidth(-0.5)).toBeNull();
    expect(patchStrokeWidth(Number.NaN)).toBeNull();
  });
});

describe('effectiveStroke', () => {
  it('falls back to the renderer defaults when the shape has no stroke', () => {
    expect(effectiveStroke(undefined)).toEqual({
      color: '#000000',
      widthMm: 0.2,
      style: 'solid',
      enabled: true,
    });
  });

  it('reads stroke overrides, reporting a `none` style as disabled', () => {
    expect(
      effectiveStroke({ stroke: { color: '#1F2937', widthMm: 0.5, style: 'dashed' } }),
    ).toEqual({ color: '#1F2937', widthMm: 0.5, style: 'dashed', enabled: true });
    expect(effectiveStroke({ stroke: { style: 'none' } }).enabled).toBe(false);
  });
});

describe('effectiveFill', () => {
  it('returns the fill colour, or null when there is none', () => {
    expect(effectiveFill({ fill: '#FF00FF' })).toBe('#FF00FF');
    expect(effectiveFill({ stroke: { color: '#000' } })).toBeNull();
    expect(effectiveFill(undefined)).toBeNull();
  });

  it('exposes a sensible default fill colour for first enable', () => {
    expect(DEFAULT_FILL_COLOR).toBe('#FFFFFF');
  });
});

describe('isBoldWeight', () => {
  it('treats the bold keyword and numeric steps >= 600 as bold', () => {
    expect(isBoldWeight('bold')).toBe(true);
    expect(isBoldWeight(700)).toBe(true);
    expect(isBoldWeight(600)).toBe(true);
  });

  it('treats normal / light weights and undefined as not bold', () => {
    expect(isBoldWeight('normal')).toBe(false);
    expect(isBoldWeight(400)).toBe(false);
    expect(isBoldWeight(undefined)).toBe(false);
  });
});

function imageElement(overrides: Partial<TemplateElement> = {}): TemplateElement {
  return {
    id: 'el_img',
    type: 'image',
    frame: FRAME,
    z: 1,
    src: 'https://cdn.example.com/logo.png',
    fit: 'cover',
    ...overrides,
  } as TemplateElement;
}

describe('effectiveImageFit', () => {
  it("returns the image element's fit mode", () => {
    expect(effectiveImageFit(imageElement())).toBe('cover');
    expect(effectiveImageFit(imageElement({ fit: 'fill' } as Partial<TemplateElement>))).toBe(
      'fill',
    );
  });

  it('falls back to the default fit for a non-image element', () => {
    expect(effectiveImageFit(textElement())).toBe(DEFAULT_IMAGE_FIT);
    expect(DEFAULT_IMAGE_FIT).toBe('contain');
  });
});

describe('imageUploadError', () => {
  it('accepts an image file within the size cap', () => {
    expect(imageUploadError({ type: 'image/png', size: 1024 })).toBeNull();
    expect(imageUploadError({ type: 'image/svg+xml', size: MAX_IMAGE_UPLOAD_BYTES })).toBeNull();
  });

  it('rejects a non-image file', () => {
    expect(imageUploadError({ type: 'application/pdf', size: 10 })).toBe(
      'Please choose an image file.',
    );
    expect(imageUploadError({ type: '', size: 10 })).toBe('Please choose an image file.');
  });

  it('rejects an oversized image (large image handled)', () => {
    expect(imageUploadError({ type: 'image/png', size: MAX_IMAGE_UPLOAD_BYTES + 1 })).toBe(
      'Image is too large (max 2 MB).',
    );
  });
});

function asTextEl(overrides: Partial<TextElement> = {}): TextElement {
  return {
    id: 'el_txt',
    type: 'text',
    frame: { xMm: 15, yMm: 30, wMm: 60, hMm: 7 },
    z: 1,
    text: 'Sample',
    ...overrides,
  };
}

describe('FONT_FAMILY_GROUPS & ALL_FONT_FAMILIES', () => {
  it('groups 24 Sans-serif, Serif, and Monospace fonts', () => {
    expect(FONT_FAMILY_GROUPS.map((g) => g.label)).toEqual(['Sans-serif', 'Serif', 'Monospace']);
    expect(ALL_FONT_FAMILIES).toHaveLength(24);
    expect(ALL_FONT_FAMILIES).toContain('Inter');
    expect(ALL_FONT_FAMILIES).toContain('Playfair Display');
    expect(ALL_FONT_FAMILIES).toContain('JetBrains Mono');
  });
});

describe('detectTextType & applyTextTypePreset', () => {
  it('detects paragraph on a freshly created default text element', () => {
    expect(detectTextType(asTextEl(), DEFAULT_FONT)).toBe('paragraph');
  });

  it('round-trips every preset through applyTextTypePreset -> detectTextType and passes schema validation', () => {
    for (const preset of TEXT_TYPE_PRESETS) {
      const base = asTextEl({ frame: { xMm: 10, yMm: 10, wMm: 50, hMm: 4 } });
      const patch = applyTextTypePreset(base, preset.id, DEFAULT_FONT);
      expect(patch).not.toBeNull();
      if (!patch) throw new Error('expected patch');
      const updated: TextElement = { ...base, ...patch };
      expect(detectTextType(updated, DEFAULT_FONT)).toBe(preset.id);
      expect(updated.frame.hMm).toBeGreaterThanOrEqual(preset.minHeightMm);
      expect(validateElement(updated, 'doc.pages[0].elements[0]')).toEqual([]);
    }
  });

  it('restores default font family when switching away from Code / Monospace and preserves growing hMm: null', () => {
    const codePatch = applyTextTypePreset(
      asTextEl({ frame: { xMm: 10, yMm: 10, wMm: 50, hMm: null } }),
      'code',
      DEFAULT_FONT,
    );
    if (!codePatch) throw new Error('expected codePatch');
    expect(codePatch.style.font?.family).toBe('JetBrains Mono');
    expect(codePatch.frame.hMm).toBeNull();

    const h2Patch = applyTextTypePreset(
      asTextEl({ style: codePatch.style, frame: codePatch.frame }),
      'h2',
      DEFAULT_FONT,
    );
    if (!h2Patch) throw new Error('expected h2Patch');
    expect(h2Patch.style.font?.family).toBe('Inter');
    expect(h2Patch.frame.hMm).toBeNull();
  });

  it('reports custom when manually tweaked away from presets and returns null for unknown preset ID', () => {
    const custom = asTextEl({ style: { font: { sizePt: 15.5, weight: 700 }, color: '#DC2626' } });
    expect(detectTextType(custom, DEFAULT_FONT)).toBe('custom');
    expect(
      applyTextTypePreset(asTextEl(), 'unknown' as unknown as 'title', DEFAULT_FONT),
    ).toBeNull();
  });
});

describe('font weight & italic helpers', () => {
  it('maps weight steps to FONT_WEIGHT_OPTIONS values and back', () => {
    expect(FONT_WEIGHT_OPTIONS).toHaveLength(6);
    expect(effectiveFontWeightValue(undefined)).toBe('normal');
    expect(effectiveFontWeightValue({ font: { weight: 300 } })).toBe('300');
    expect(effectiveFontWeightValue({ font: { weight: 500 } })).toBe('500');
    expect(effectiveFontWeightValue({ font: { weight: 600 } })).toBe('600');
    expect(effectiveFontWeightValue({ font: { weight: 'bold' } })).toBe('bold');
    expect(effectiveFontWeightValue({ font: { weight: 800 } })).toBe('800');

    expect(optionValueToFontWeight('600')).toBe(600);
    expect(optionValueToFontWeight('bold')).toBe('bold');
    expect(optionValueToFontWeight('invalid')).toBe('normal');
  });

  it('reads and toggles italic font style cleanly', () => {
    expect(isItalicFont(undefined)).toBe(false);
    const italic = setTextItalic({ font: { sizePt: 12 } }, true);
    expect(isItalicFont(italic)).toBe(true);
    expect(italic.font).toEqual({ sizePt: 12, style: 'italic' });
    expect(isItalicFont(setTextItalic(italic, false))).toBe(false);
  });
});

describe('text colour & swatches', () => {
  it('resolves hex and shorthand colours and falls back safely for pickerHex', () => {
    expect(TEXT_COLOR_SWATCHES.length).toBeGreaterThanOrEqual(8);
    expect(effectiveTextColor(undefined)).toEqual({
      value: DEFAULT_TEXT_COLOR,
      pickerHex: DEFAULT_TEXT_COLOR,
    });
    expect(effectiveTextColor({ color: '#abc' })).toEqual({
      value: '#abc',
      pickerHex: '#AABBCC',
    });
    expect(effectiveTextColor({ color: 'rebeccapurple' })).toEqual({
      value: 'rebeccapurple',
      pickerHex: DEFAULT_TEXT_COLOR,
    });
  });

  it('sets and clears foreground colour without leaving undefined keys', () => {
    const withColor = setTextColor({ fill: DEFAULT_TEXT_FILL_COLOR }, '  #4F46E5  ');
    expect(withColor).toEqual({ fill: DEFAULT_TEXT_FILL_COLOR, color: '#4F46E5' });

    const cleared = setTextColor(withColor, '   ');
    expect(cleared).toEqual({ fill: DEFAULT_TEXT_FILL_COLOR });
    expect('color' in cleared).toBe(false);
  });
});

describe('text horizontal & vertical alignment', () => {
  it('defaults to left/top and updates each axis independently', () => {
    expect(effectiveTextAlign(undefined)).toEqual({ horizontal: 'left', vertical: 'top' });
    const centered = setTextHorizontalAlign(undefined, 'center');
    const middleCentered = setTextVerticalAlign(centered, 'middle');
    expect(effectiveTextAlign(middleCentered)).toEqual({
      horizontal: 'center',
      vertical: 'middle',
    });
  });
});

describe('text border & padding helpers', () => {
  it('supports none, all, bottom, left, and topBottom placements and rejects invalid widths', () => {
    expect(BORDER_PLACEMENT_OPTIONS).toHaveLength(5);
    expect(effectiveTextBorder(undefined)).toEqual({
      placement: 'none',
      lineStyle: 'solid',
      widthMm: DEFAULT_TEXT_BORDER_WIDTH_MM,
      color: DEFAULT_TEXT_BORDER_COLOR,
      pickerHex: DEFAULT_TEXT_BORDER_COLOR,
      enabled: false,
    });

    for (const placement of ['all', 'bottom', 'left', 'topBottom'] as const) {
      const styled = setTextBorder(undefined, {
        placement,
        lineStyle: 'dashed',
        widthMm: 0.5,
        color: '#4F46E5',
      });
      if (!styled) throw new Error('expected styled border');
      expect(effectiveTextBorder(styled)).toMatchObject({
        placement,
        lineStyle: 'dashed',
        widthMm: 0.5,
        color: '#4F46E5',
        enabled: true,
      });
    }

    const allSides = setTextBorder(undefined, { placement: 'all' });
    if (!allSides) throw new Error('expected allSides');
    const cleared = setTextBorder(allSides, {
      placement: 'none',
    });
    if (!cleared) throw new Error('expected cleared');
    expect('border' in cleared).toBe(false);

    expect(setTextBorder(undefined, { placement: 'all', widthMm: 0 })).toBeNull();
    expect(setTextBorder(undefined, { placement: 'all', widthMm: -1 })).toBeNull();
  });

  it('sets per-side padding (mm) and omits padding when all four sides return to 0', () => {
    expect(effectivePadding(undefined)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(setTextPaddingSide(undefined, 'top', -1)).toBeNull();
    expect(setTextPaddingSide(undefined, 'top', Number.NaN)).toBeNull();

    const padded = setTextPaddingSide(undefined, 'left', 2.46);
    if (!padded) throw new Error('expected padded');
    expect(effectivePadding(padded)).toEqual({ top: 0, right: 0, bottom: 0, left: 2.5 });

    const reset = setTextPaddingSide(padded, 'left', 0);
    if (!reset) throw new Error('expected reset');
    expect('padding' in reset).toBe(false);
  });
});
