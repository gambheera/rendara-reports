import type {
  AlignmentStyle,
  BorderSide,
  BorderStyle,
  ElementStyle,
  FontSpec,
  FontStyle,
  FontWeight,
  Frame,
  HorizontalAlign,
  ImageFit,
  LineStyle,
  PaddingMm,
  StrokeStyle,
  TemplateElement,
  TextElement,
  TextFont,
  VerticalAlign,
} from '@rendara/report-schema';

/**
 * Pure, framework-agnostic helpers backing the Properties panel's per-element
 * editors (E6-S1). They turn a raw input value into an immutable patch the
 * designer store can apply via `updateElement`, applying the same guards the
 * schema validator enforces (`frame.wMm > 0`, `frame.hMm >= 0`) so an out-of-range
 * keystroke is a no-op rather than an invalid document. Everything here is pure so
 * the component stays thin and the logic carries the high coverage bar.
 *
 * Frames and font sizes are authored in the template's units (millimetres /
 * points); the renderer converts to px (brief §5, §7).
 */

/** The editable fields of a {@link Frame} the Layout section exposes. */
export type FrameField = 'xMm' | 'yMm' | 'wMm' | 'hMm';

/** Rounds a millimetre value to 0.1 mm — enough precision for placement, tidy in the model. */
export function roundMm(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Returns a copy of `frame` with `field` set to `value` (rounded to 0.1 mm), or
 * `null` when the edit is invalid so the caller can no-op:
 *  - any field rejects a non-finite value (a blank/`NaN` input);
 *  - `wMm` must stay `> 0` and `hMm` `>= 0` (mirrors `validateElement`); a growing
 *    element (`hMm: null`) is not editable through this path and is left untouched.
 *
 * `xMm`/`yMm` may be negative (an element can sit partly off the page), matching
 * the schema, which only requires them finite.
 */
export function patchFrameField(frame: Frame, field: FrameField, value: number): Frame | null {
  if (!Number.isFinite(value)) {
    return null;
  }
  const next = roundMm(value);
  switch (field) {
    case 'wMm':
      return next > 0 ? { ...frame, wMm: next } : null;
    case 'hMm':
      // A growing element has no concrete height to edit here.
      if (frame.hMm === null || next < 0) {
        return null;
      }
      return { ...frame, hMm: next };
    case 'xMm':
      return { ...frame, xMm: next };
    case 'yMm':
      return { ...frame, yMm: next };
  }
}

/**
 * Immutably merges `patch` into `style.font`, returning a new {@link ElementStyle}.
 * `updateElement` shallow-merges, so editing one font field must carry the rest of
 * the style (and the rest of the font) forward — this is the single place that
 * deep-merge happens, so a size edit never drops an existing weight, and vice versa.
 */
export function setTextFont(
  style: ElementStyle | undefined,
  patch: Partial<TextFont>,
): ElementStyle {
  return { ...style, font: { ...style?.font, ...patch } };
}

/** The resolved font shown in the Text section's inputs (override layered over the document default). */
export interface EffectiveFont {
  /** Family name, the element's override or the document default. */
  readonly family: string;
  /** Size in points, the element's override or the document default. */
  readonly sizePt: number;
  /** Whether the resolved weight reads as bold (drives the Reg/Bold toggle). */
  readonly bold: boolean;
}

/**
 * The font the renderer will actually paint for `element`: each field is the
 * element-level override ({@link ElementStyle.font}) when present, else the
 * document {@link FontSpec default} — exactly the precedence the renderer applies
 * (page-view-model `textRunStyle`), so the panel shows what the canvas shows.
 * `bold` reports whether the resolved weight is `'bold'` or a numeric step `>= 600`.
 */
export function effectiveFont(element: TemplateElement, defaultFont: FontSpec): EffectiveFont {
  const font = element.style?.font;
  return {
    family: font?.family ?? defaultFont.family,
    sizePt: font?.sizePt ?? defaultFont.sizePt,
    bold: isBoldWeight(font?.weight),
  };
}

/** True when a {@link FontWeight} reads as bold: the `'bold'` keyword or a numeric step `>= 600`. */
export function isBoldWeight(weight: FontWeight | undefined): boolean {
  if (weight === undefined) {
    return false;
  }
  return weight === 'bold' || (typeof weight === 'number' && weight >= 600);
}

/**
 * Immutably merges `patch` into `style.stroke`, returning a new {@link ElementStyle}.
 * Like {@link setTextFont}: `updateElement` shallow-merges `style`, so editing one
 * stroke field (e.g. the colour) must carry the rest of the style (and the rest of
 * the stroke) forward — this is the single place that deep-merge happens, so a
 * colour edit never drops an existing width, and vice versa.
 */
export function setShapeStroke(
  style: ElementStyle | undefined,
  patch: Partial<StrokeStyle>,
): ElementStyle {
  return { ...style, stroke: { ...style?.stroke, ...patch } };
}

/**
 * Sets (or clears) a shape's interior {@link ElementStyle.fill}. Passing a colour
 * sets it; passing `undefined` **omits** the key entirely (rather than leaving a
 * `fill: undefined`), so a cleared fill round-trips through the schema as an absent
 * field — exactly the "no fill" state the renderer reads (`style?.fill ?? null`).
 */
export function setShapeFill(
  style: ElementStyle | undefined,
  fill: string | undefined,
): ElementStyle {
  // A locally-mutable view so the `fill` key can be set or removed without a
  // throwaway destructure or a `delete` on the readonly {@link ElementStyle.fill}.
  const next: { fill?: string } & Omit<ElementStyle, 'fill'> = { ...style };
  if (fill === undefined) {
    delete next.fill;
  } else {
    next.fill = fill;
  }
  return next;
}

/**
 * Validates a stroke-width edit (mm): rejects a non-finite value (a blank/`NaN`
 * input) and a negative one — mirroring `validateStroke` (`widthMm >= 0`) — so an
 * out-of-range keystroke is a no-op. Returns the value rounded to 0.1 mm, or `null`.
 */
export function patchStrokeWidth(value: number): number | null {
  if (!Number.isFinite(value) || value < 0) {
    return null;
  }
  return roundMm(value);
}

/** The resolved stroke shown in the Shape section's inputs. */
export interface EffectiveStroke {
  /** Stroke colour, the element's override or the renderer default (`#000000`). */
  readonly color: string;
  /** Stroke width in millimetres, the override or the renderer default (0.2 mm). */
  readonly widthMm: number;
  /** Line style, the override or the default (`solid`). */
  readonly style: LineStyle;
  /** Whether the shape paints a visible outline (false when the style is `none`). */
  readonly enabled: boolean;
}

/**
 * The stroke the renderer will actually paint for a shape: each field is the
 * element-level override ({@link StrokeStyle}) when present, else the renderer's
 * default — matching `resolveStroke` (page-view-model), so the panel shows what the
 * canvas shows. A `'none'` style reports `enabled: false` (no outline painted).
 */
export function effectiveStroke(style: ElementStyle | undefined): EffectiveStroke {
  const stroke = style?.stroke;
  const lineStyle = stroke?.style ?? DEFAULT_STROKE_STYLE;
  return {
    color: stroke?.color ?? DEFAULT_STROKE_COLOR,
    widthMm: stroke?.widthMm ?? DEFAULT_STROKE_WIDTH_MM,
    style: lineStyle,
    enabled: lineStyle !== 'none',
  };
}

/** The shape's interior fill colour, or `null` for no fill (matches the renderer). */
export function effectiveFill(style: ElementStyle | undefined): string | null {
  return style?.fill ?? null;
}

/**
 * The fit mode the renderer will paint for an image element (E6-S3): the
 * element's `fit` when present, else `'contain'` (the same default the palette
 * stamps on a freshly-dropped image, and a safe scale-to-fit for an unknown
 * value). Mirrors the {@link effectiveStroke}/{@link effectiveFont} pattern so the
 * panel always shows a concrete option.
 */
export function effectiveImageFit(element: TemplateElement): ImageFit {
  return element.type === 'image' ? element.fit : DEFAULT_IMAGE_FIT;
}

/** The fit a new/unknown image falls back to (matches the palette default and the schema's safe scale-to-fit). */
export const DEFAULT_IMAGE_FIT: ImageFit = 'contain';

/**
 * The largest image file the designer accepts as an upload (2 MB). An uploaded
 * image is embedded into the Template JSON as a base64 `data:` URI, so an
 * oversized file would bloat the contract document and the in-memory store —
 * this cap keeps templates portable. URL sources are unaffected (they reference
 * the image, they don't embed it).
 */
export const MAX_IMAGE_UPLOAD_BYTES = 2 * 1024 * 1024;

/** The minimal shape of a picked {@link File} the upload guard inspects (so the helper stays DOM-free and unit-testable). */
export interface UploadCandidate {
  /** The file's MIME type (e.g. `image/png`); a non-`image/*` type is rejected. */
  readonly type: string;
  /** The file's size in bytes; checked against {@link MAX_IMAGE_UPLOAD_BYTES}. */
  readonly size: number;
}

/**
 * Validates a picked file before it is read into a `data:` URI (E6-S3): rejects a
 * non-image MIME type and a file over {@link MAX_IMAGE_UPLOAD_BYTES}, returning a
 * human-readable message for the panel's inline error, or `null` when the file is
 * acceptable. Pure so the size/type policy carries the high coverage bar; the
 * actual `FileReader` read (the stateful, browser-only bit) stays in the component.
 */
export function imageUploadError(file: UploadCandidate): string | null {
  if (!file.type.startsWith('image/')) {
    return 'Please choose an image file.';
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    const maxMb = Math.round(MAX_IMAGE_UPLOAD_BYTES / (1024 * 1024));
    return `Image is too large (max ${maxMb} MB).`;
  }
  return null;
}

/** Renderer-mirrored stroke defaults (page-view-model `resolveStroke`), for the panel inputs. */
const DEFAULT_STROKE_COLOR = '#000000';
const DEFAULT_STROKE_WIDTH_MM = 0.2;
const DEFAULT_STROKE_STYLE: LineStyle = 'solid';
/** The fill colour offered when a shape's fill is first enabled (white interior). */
export const DEFAULT_FILL_COLOR = '#FFFFFF';

// ---------------------------------------------------------------------------
// Rich Text Typography, Alignment & Box Appearance Helpers
// ---------------------------------------------------------------------------

/** A grouped category of font families offered in the Designer's Font family picker. */
export interface FontFamilyGroup {
  readonly label: string;
  readonly families: readonly string[];
}

/** Expanded font library grouped by category (sans-serif, serif, monospace). */
export const FONT_FAMILY_GROUPS: readonly FontFamilyGroup[] = [
  {
    label: 'Sans-serif',
    families: [
      'Inter',
      'Roboto',
      'Open Sans',
      'Lato',
      'Montserrat',
      'Poppins',
      'DM Sans',
      'Segoe UI',
      'Arial',
      'Helvetica',
      'Verdana',
      'Tahoma',
      'Trebuchet MS',
    ],
  },
  {
    label: 'Serif',
    families: [
      'Merriweather',
      'Playfair Display',
      'Lora',
      'Georgia',
      'Times New Roman',
      'Palatino Linotype',
    ],
  },
  {
    label: 'Monospace',
    families: ['JetBrains Mono', 'Fira Code', 'Source Code Pro', 'Consolas', 'Courier New'],
  },
];

/** Flat set of all built-in font families, for checking if a document default needs prepending. */
export const ALL_FONT_FAMILIES: readonly string[] = FONT_FAMILY_GROUPS.flatMap((g) => g.families);

/** Semantic typography preset identifiers for one-click report text styling. */
export type TextTypeId =
  | 'title'
  | 'h1'
  | 'h2'
  | 'subheading'
  | 'paragraph'
  | 'caption'
  | 'quote'
  | 'code';

/** Definition of one typography preset in the Text type dropdown. */
export interface TextTypePreset {
  readonly id: TextTypeId;
  readonly label: string;
  readonly sizePt: number;
  readonly weight: FontWeight;
  readonly fontStyle: FontStyle;
  readonly color: string;
  readonly family?: string;
  /** Minimum height (mm) ensured when applying the preset so larger headings never clip. */
  readonly minHeightMm: number;
}

/** Default report text colour (`--rdr-text-color` in the shared renderer). */
export const DEFAULT_TEXT_COLOR = '#111827';

/** Subtle default background fill when enabling box fill on a text element. */
export const DEFAULT_TEXT_FILL_COLOR = '#EEF2FF';

/** Default border colour and width when enabling a text box border. */
export const DEFAULT_TEXT_BORDER_COLOR = '#CBD5E1';
export const DEFAULT_TEXT_BORDER_WIDTH_MM = 0.3;

/** Curated semantic typography presets (Title, Headings, Paragraph, Caption, Quote, Code). */
export const TEXT_TYPE_PRESETS: readonly TextTypePreset[] = [
  {
    id: 'title',
    label: 'Title (24 pt)',
    sizePt: 24,
    weight: 'bold',
    fontStyle: 'normal',
    color: DEFAULT_TEXT_COLOR,
    minHeightMm: 12,
  },
  {
    id: 'h1',
    label: 'Heading 1 (18 pt)',
    sizePt: 18,
    weight: 'bold',
    fontStyle: 'normal',
    color: DEFAULT_TEXT_COLOR,
    minHeightMm: 10,
  },
  {
    id: 'h2',
    label: 'Heading 2 (14 pt)',
    sizePt: 14,
    weight: 600,
    fontStyle: 'normal',
    color: DEFAULT_TEXT_COLOR,
    minHeightMm: 8,
  },
  {
    id: 'subheading',
    label: 'Subheading (12 pt)',
    sizePt: 12,
    weight: 500,
    fontStyle: 'normal',
    color: '#374151',
    minHeightMm: 7,
  },
  {
    id: 'paragraph',
    label: 'Paragraph (10 pt)',
    sizePt: 10,
    weight: 'normal',
    fontStyle: 'normal',
    color: DEFAULT_TEXT_COLOR,
    minHeightMm: 6,
  },
  {
    id: 'caption',
    label: 'Caption (8.5 pt)',
    sizePt: 8.5,
    weight: 'normal',
    fontStyle: 'normal',
    color: '#6B7280',
    minHeightMm: 5,
  },
  {
    id: 'quote',
    label: 'Quote / Italic (10.5 pt)',
    sizePt: 10.5,
    weight: 'normal',
    fontStyle: 'italic',
    color: '#374151',
    minHeightMm: 7,
  },
  {
    id: 'code',
    label: 'Code / Monospace (9.5 pt)',
    sizePt: 9.5,
    weight: 'normal',
    fontStyle: 'normal',
    color: DEFAULT_TEXT_COLOR,
    family: 'JetBrains Mono',
    minHeightMm: 6,
  },
];

/** Normalizes equivalent CSS/schema weights (`'normal'`↔`400`, `'bold'`↔`700`) for comparison. */
function normalizeWeightStep(weight: FontWeight | undefined): number {
  if (weight === undefined || weight === 'normal') return 400;
  if (weight === 'bold') return 700;
  return weight;
}

/**
 * Detects which {@link TextTypePreset} matches `element`'s current typography, or
 * `'custom'` when manually customized away from the presets.
 */
export function detectTextType(element: TextElement, defaultFont: FontSpec): TextTypeId | 'custom' {
  const font = element.style?.font;
  const family = font?.family ?? defaultFont.family;
  const sizePt = font?.sizePt ?? defaultFont.sizePt;
  const weight = normalizeWeightStep(font?.weight);
  const slant: FontStyle = font?.style ?? 'normal';
  const color = (element.style?.color ?? DEFAULT_TEXT_COLOR).toUpperCase();

  for (const preset of TEXT_TYPE_PRESETS) {
    if (preset.family !== undefined && family !== preset.family) {
      continue;
    }
    if (
      preset.family === undefined &&
      family === 'JetBrains Mono' &&
      defaultFont.family !== 'JetBrains Mono'
    ) {
      continue;
    }
    if (
      sizePt === preset.sizePt &&
      weight === normalizeWeightStep(preset.weight) &&
      slant === preset.fontStyle &&
      color === preset.color.toUpperCase()
    ) {
      return preset.id;
    }
  }
  return 'custom';
}

/**
 * Applies a {@link TextTypePreset} to `element`, returning updated `{ style, frame }`.
 * Preserves box decoration (fill/border/padding/align) and grows `frame.hMm` if it
 * was shorter than `preset.minHeightMm` so large headings never clip vertically.
 */
export function applyTextTypePreset(
  element: TextElement,
  presetId: TextTypeId,
  defaultFont: FontSpec,
): { readonly style: ElementStyle; readonly frame: Frame } | null {
  const preset = TEXT_TYPE_PRESETS.find((p) => p.id === presetId);
  if (!preset) {
    return null;
  }
  const currentFamily = element.style?.font?.family;
  const nextFamily =
    preset.family ?? (currentFamily === 'JetBrains Mono' ? defaultFont.family : currentFamily);
  const nextFont: TextFont = {
    ...(nextFamily !== undefined ? { family: nextFamily } : {}),
    sizePt: preset.sizePt,
    weight: preset.weight,
    style: preset.fontStyle,
  };
  const style: ElementStyle = {
    ...element.style,
    font: nextFont,
    color: preset.color,
  };
  const hMm = element.frame.hMm === null ? null : Math.max(element.frame.hMm, preset.minHeightMm);
  const frame: Frame = { ...element.frame, hMm };
  return { style, frame };
}

/** Font weight tier options offered in the Weight dropdown. */
export interface FontWeightOption {
  readonly value: string;
  readonly weight: FontWeight;
  readonly label: string;
}

export const FONT_WEIGHT_OPTIONS: readonly FontWeightOption[] = [
  { value: '300', weight: 300, label: 'Light (300)' },
  { value: 'normal', weight: 'normal', label: 'Regular (400)' },
  { value: '500', weight: 500, label: 'Medium (500)' },
  { value: '600', weight: 600, label: 'Semibold (600)' },
  { value: 'bold', weight: 'bold', label: 'Bold (700)' },
  { value: '800', weight: 800, label: 'Extra Bold (800)' },
];

/** Maps an element's `font.weight` to the matching {@link FONT_WEIGHT_OPTIONS} value. */
export function effectiveFontWeightValue(style: ElementStyle | undefined): string {
  const step = normalizeWeightStep(style?.font?.weight);
  if (step <= 300) return '300';
  if (step === 400) return 'normal';
  if (step === 500) return '500';
  if (step === 600) return '600';
  if (step === 700) return 'bold';
  return '800';
}

/** Converts a {@link FONT_WEIGHT_OPTIONS} select value back to a schema {@link FontWeight}. */
export function optionValueToFontWeight(value: string): FontWeight {
  const match = FONT_WEIGHT_OPTIONS.find((opt) => opt.value === value);
  return match ? match.weight : 'normal';
}

/** True when `style.font.style` is `'italic'`. */
export function isItalicFont(style: ElementStyle | undefined): boolean {
  return style?.font?.style === 'italic';
}

/** Sets `style.font.style` to `'italic'` or `'normal'`, preserving all other font/style fields. */
export function setTextItalic(style: ElementStyle | undefined, italic: boolean): ElementStyle {
  return setTextFont(style, { style: italic ? 'italic' : 'normal' });
}

/** Quick-pick report colour swatches for text foreground colour. */
export interface ColorSwatch {
  readonly color: string;
  readonly label: string;
}

export const TEXT_COLOR_SWATCHES: readonly ColorSwatch[] = [
  { color: '#111827', label: 'Ink' },
  { color: '#374151', label: 'Slate' },
  { color: '#6B7280', label: 'Muted' },
  { color: '#4F46E5', label: 'Indigo' },
  { color: '#0284C7', label: 'Sky' },
  { color: '#16A34A', label: 'Emerald' },
  { color: '#D97706', label: 'Amber' },
  { color: '#DC2626', label: 'Red' },
];

/** Expands `#rgb` → `#rrggbb` or falls back to `DEFAULT_TEXT_COLOR` so `<input type="color">` is always valid. */
function normalizeHexColor(color: string | undefined, fallback = DEFAULT_TEXT_COLOR): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

/** Resolved foreground text colour for both `<input type="color">` (`pickerHex`) and text readout (`value`). */
export function effectiveTextColor(style: ElementStyle | undefined): {
  readonly value: string;
  readonly pickerHex: string;
} {
  const raw = style?.color;
  const pickerHex = normalizeHexColor(raw, DEFAULT_TEXT_COLOR);
  return {
    value: raw ?? DEFAULT_TEXT_COLOR,
    pickerHex,
  };
}

/**
 * Sets (or clears) a text element's foreground `style.color`. Passing `undefined` or
 * blank omits `color` so it inherits the renderer default; a non-empty string sets it.
 */
export function setTextColor(
  style: ElementStyle | undefined,
  color: string | undefined,
): ElementStyle {
  const trimmed = color?.trim() ?? '';
  const next: { color?: string } & Omit<ElementStyle, 'color'> = { ...style };
  if (trimmed === '') {
    delete next.color;
  } else {
    next.color = trimmed;
  }
  return next;
}

/** Resolved horizontal + vertical alignment for a text element. */
export interface EffectiveTextAlign {
  readonly horizontal: HorizontalAlign;
  readonly vertical: VerticalAlign;
}

export function effectiveTextAlign(style: ElementStyle | undefined): EffectiveTextAlign {
  return {
    horizontal: style?.align?.horizontal ?? 'left',
    vertical: style?.align?.vertical ?? 'top',
  };
}

export function setTextHorizontalAlign(
  style: ElementStyle | undefined,
  horizontal: HorizontalAlign,
): ElementStyle {
  const align: AlignmentStyle = { ...style?.align, horizontal };
  return { ...style, align };
}

export function setTextVerticalAlign(
  style: ElementStyle | undefined,
  vertical: VerticalAlign,
): ElementStyle {
  const align: AlignmentStyle = { ...style?.align, vertical };
  return { ...style, align };
}

/** Preset border placements for text boxes (section rules, callout bars, full boxes). */
export type BorderPlacement = 'none' | 'all' | 'bottom' | 'left' | 'topBottom';

export interface BorderPlacementOption {
  readonly value: BorderPlacement;
  readonly label: string;
}

export const BORDER_PLACEMENT_OPTIONS: readonly BorderPlacementOption[] = [
  { value: 'none', label: 'None' },
  { value: 'all', label: 'All sides' },
  { value: 'bottom', label: 'Bottom rule' },
  { value: 'left', label: 'Left accent' },
  { value: 'topBottom', label: 'Top & bottom' },
];

export interface EffectiveTextBorder {
  readonly placement: BorderPlacement;
  readonly lineStyle: Exclude<LineStyle, 'none'>;
  readonly widthMm: number;
  readonly color: string;
  readonly pickerHex: string;
  readonly enabled: boolean;
}

function isActiveSide(side: BorderSide | undefined): boolean {
  return (
    side !== undefined &&
    side.style !== 'none' &&
    (side.widthMm ?? DEFAULT_TEXT_BORDER_WIDTH_MM) > 0
  );
}

/** Reads the effective border state of a text element for the Appearance section. */
export function effectiveTextBorder(style: ElementStyle | undefined): EffectiveTextBorder {
  const border = style?.border;
  const top = isActiveSide(border?.top);
  const right = isActiveSide(border?.right);
  const bottom = isActiveSide(border?.bottom);
  const left = isActiveSide(border?.left);

  let placement: BorderPlacement = 'none';
  if (top && right && bottom && left) {
    placement = 'all';
  } else if (!top && !right && bottom && !left) {
    placement = 'bottom';
  } else if (!top && !right && !bottom && left) {
    placement = 'left';
  } else if (top && !right && bottom && !left) {
    placement = 'topBottom';
  } else if (top || right || bottom || left) {
    placement = 'all';
  }

  const refSide = border?.bottom ?? border?.left ?? border?.top ?? border?.right;
  const rawStyle = refSide?.style;
  const lineStyle: Exclude<LineStyle, 'none'> =
    rawStyle && rawStyle !== 'none' ? rawStyle : 'solid';
  const widthMm =
    refSide?.widthMm !== undefined && refSide.widthMm > 0
      ? refSide.widthMm
      : DEFAULT_TEXT_BORDER_WIDTH_MM;
  const color = refSide?.color ?? DEFAULT_TEXT_BORDER_COLOR;

  return {
    placement,
    lineStyle,
    widthMm,
    color,
    pickerHex: normalizeHexColor(color, DEFAULT_TEXT_BORDER_COLOR),
    enabled: placement !== 'none',
  };
}

/** Updates a text element's `style.border` from a partial border configuration patch. */
export function setTextBorder(
  style: ElementStyle | undefined,
  patch: Partial<{
    readonly placement: BorderPlacement;
    readonly lineStyle: Exclude<LineStyle, 'none'>;
    readonly widthMm: number;
    readonly color: string;
  }>,
): ElementStyle | null {
  const current = effectiveTextBorder(style);
  const placement = patch.placement ?? current.placement;
  const lineStyle = patch.lineStyle ?? current.lineStyle;
  const widthMm = patch.widthMm !== undefined ? patchStrokeWidth(patch.widthMm) : current.widthMm;
  if (widthMm === null || widthMm <= 0) {
    return null;
  }
  const color = (patch.color ?? current.color).trim() || DEFAULT_TEXT_BORDER_COLOR;

  const next: { border?: BorderStyle } & Omit<ElementStyle, 'border'> = { ...style };
  if (placement === 'none') {
    delete next.border;
    return next;
  }

  const side: BorderSide = { widthMm, style: lineStyle, color };
  switch (placement) {
    case 'all':
      next.border = { top: side, right: side, bottom: side, left: side };
      break;
    case 'bottom':
      next.border = { bottom: side };
      break;
    case 'left':
      next.border = { left: side };
      break;
    case 'topBottom':
      next.border = { top: side, bottom: side };
      break;
  }
  return next;
}

export type PaddingSide = 'top' | 'right' | 'bottom' | 'left';

/** Resolved inner padding (mm) for all 4 sides of a text box (`0` where unset). */
export function effectivePadding(style: ElementStyle | undefined): Required<PaddingMm> {
  const p = style?.padding;
  return {
    top: p?.top ?? 0,
    right: p?.right ?? 0,
    bottom: p?.bottom ?? 0,
    left: p?.left ?? 0,
  };
}

/**
 * Sets one side of `style.padding` (rounded to 0.1 mm), rejecting negative/NaN
 * values. Omits `style.padding` completely if all four sides become `0`.
 */
export function setTextPaddingSide(
  style: ElementStyle | undefined,
  side: PaddingSide,
  valueMm: number,
): ElementStyle | null {
  if (!Number.isFinite(valueMm) || valueMm < 0) {
    return null;
  }
  const current = effectivePadding(style);
  const updated: Required<PaddingMm> = { ...current, [side]: roundMm(valueMm) };
  const next: { padding?: PaddingMm } & Omit<ElementStyle, 'padding'> = { ...style };
  if (updated.top === 0 && updated.right === 0 && updated.bottom === 0 && updated.left === 0) {
    delete next.padding;
    return next;
  }
  next.padding = updated;
  return next;
}
