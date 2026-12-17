/**
 * How large the timer's number can be in the room it has. Advance widths of
 * Manrope SemiBold with tabular figures, without letter spacing: every digit
 * is as wide as any other, a colon and a dot are narrow. The layout's letter
 * spacing comes from its type and is added per character, as the browser does.
 */
const DIGIT_EMS = 0.62;
const COLON_EMS = 0.328;
const DOT_EMS = 0.2865;

/**
 * Width of a shown time, as a share of the type size, with `letterSpacingEms`
 * (the type's letter spacing over its size) after each character. Letters
 * (DNF) and signs (+2) count as digits.
 */
export function numberWidthInEms(text: string, letterSpacingEms = 0): number {
  'worklet';
  let width = 0;
  for (const character of text) {
    width += character === ':' ? COLON_EMS : character === '.' ? DOT_EMS : DIGIT_EMS;
    width += letterSpacingEms;
  }
  return width;
}

/**
 * The type size for `text`: the layout's own (`fontSize`, with its
 * `letterSpacing` in the same units) while it fits in `width`, smaller only
 * when it doesn't. The spacing shrinks with the size, so its share stays the
 * same. Before the room is measured (`width` 0), the layout's own.
 */
export function fittedNumberSize(
  text: string,
  fontSize: number,
  width: number,
  letterSpacing: number,
): number {
  'worklet';
  if (width <= 0 || fontSize <= 0) return fontSize;
  const ems = numberWidthInEms(text, letterSpacing / fontSize);
  if (ems <= 0) return fontSize;
  return Math.min(fontSize, width / ems);
}

/** Scale applied to the timer's wrapper while ready to start (`phase === 'ready'`). */
export const READY_SCALE = 1.02;

/** The layout's minimum width for the number, capped at the room once measured. */
export function fittedMinimumWidth(minimumWidth: number, width: number): number {
  'worklet';
  return width > 0 ? Math.min(minimumWidth, width) : minimumWidth;
}

/**
 * Floors a shrunk type size to physical pixels so Android's
 * `ceil(fontSize * density)` never rounds it up into the next pixel.
 */
function floorFontSizeToPixel(value: number, pixelRatio: number): number {
  'worklet';
  const pixels = Math.floor(value * pixelRatio);
  if (pixels <= 0) return 1 / pixelRatio;
  const candidate = pixels / pixelRatio;
  return Math.ceil(Math.fround(Math.fround(candidate) * Math.fround(pixelRatio))) > pixels
    ? (pixels - 1e-3) / pixelRatio
    : candidate;
}

export type NativeNumberLayout = {
  fontSize: number;
  letterSpacing: number;
  minWidth: number;
};

/**
 * Type size, scaled letter spacing and minimum box width for native
 * `TimerDigits`, reserving `scale` (the 1.02 ready pulse) and one physical
 * pixel for native text measurement `ceil` rounding.
 */
export function fittedNativeNumberLayout(
  text: string,
  fontSize: number,
  width: number,
  letterSpacing: number,
  minimumWidth: number,
  scale = 1,
  pixelRatio = 1,
): NativeNumberLayout {
  'worklet';
  if (width <= 0 || fontSize <= 0) {
    return { fontSize, letterSpacing, minWidth: minimumWidth };
  }
  const effectiveScale = scale > 0 ? scale : 1;
  const resolution = pixelRatio > 0 ? pixelRatio : 1;
  const maximumBoxWidth = Math.floor((width / effectiveScale) * resolution) / resolution;
  const textRoom = Math.max(0, maximumBoxWidth - 1 / resolution);
  const rawSize = fittedNumberSize(text, fontSize, textRoom, letterSpacing);
  const size = rawSize < fontSize ? floorFontSizeToPixel(rawSize, resolution) : fontSize;
  const spacingShare = letterSpacing / fontSize;
  const ems = numberWidthInEms(text, spacingShare);
  const measuredWidth = ems > 0 ? Math.ceil((size * ems + 0.001) * resolution) / resolution : 0;
  const cappedMinimum = fittedMinimumWidth(minimumWidth, maximumBoxWidth);
  return {
    fontSize: size,
    letterSpacing: letterSpacing * (size / fontSize),
    minWidth: Math.min(maximumBoxWidth, Math.max(cappedMinimum, measuredWidth)),
  };
}

/** The number's line over its size, as in the layouts' own types. */
const LINE_EMS = 1.04;
/** Digits are shorter than their line: this much of it is enough room for them. */
const DIGITS_SHARE = 0.86;
const SPACING_EMS = -0.034;

export type NumberType = { fontSize: number; lineHeight: number; letterSpacing: number };

/**
 * The number where the screen's height decides, lying down: as large as
 * `height` takes, up to `largest`. `tight` lets the line reach past the room,
 * which the digits themselves don't (a phone, where every pixel counts). Its
 * width is `fittedNumberSize`'s, as everywhere.
 */
export function numberForHeight(
  height: number,
  { largest, smallest, tight }: { largest: number; smallest: number; tight: boolean },
): NumberType {
  const fitting = Math.floor(height / (tight ? DIGITS_SHARE : LINE_EMS));
  const fontSize = Math.max(smallest, Math.min(largest, fitting));
  return {
    fontSize,
    lineHeight: Math.round(fontSize * LINE_EMS),
    letterSpacing: Math.round(fontSize * SPACING_EMS * 10) / 10,
  };
}
