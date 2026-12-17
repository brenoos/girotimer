/**
 * Giro's mark, "three o'clock": a 3x3 face whose center, top and right
 * stickers fuse into an L, the hands of a clock at 3:00. Drawn on a 96-unit
 * square. The app (ui/components/Mark) and the icon script
 * (scripts/make-icons.mjs) both draw from here, so it must stay free of
 * imports and of syntax Node can't strip.
 */
export const MARK_SIZE = 96;

/** Side of a sticker; stickers sit 34 units apart, 6 between them. */
export const STICKER_SIDE = 28;
export const STICKER_RADIUS = 8;
/** The soft inner corner where the two hands meet. */
export const HANDS_INNER_RADIUS = 6;

const STEP = 34;

/** Top-left corner of each sticker the hands leave free. */
export const FREE_STICKERS: readonly (readonly [number, number])[] = [
  [0, 0],
  [2 * STEP, 0],
  [0, STEP],
  [0, 2 * STEP],
  [STEP, 2 * STEP],
  [2 * STEP, 2 * STEP],
];

/** The two stickers under the hands at rest: they show while the hands turn. */
export const COVERED_STICKERS: readonly (readonly [number, number])[] = [
  [STEP, 0],
  [2 * STEP, STEP],
];

/** The hands: the minute hand up, the hour hand to the right. */
export const HANDS = {
  vertical: { x: STEP, y: 0, width: STICKER_SIDE, height: STEP + STICKER_SIDE },
  horizontal: { x: STEP, y: STEP, width: STEP + STICKER_SIDE, height: STICKER_SIDE },
} as const;

export const HANDS_PATH =
  'M42 0H54A8 8 0 0 1 62 8V28A6 6 0 0 0 68 34H88A8 8 0 0 1 96 42V54A8 8 0 0 1 88 62H42' +
  'A8 8 0 0 1 34 54V8A8 8 0 0 1 42 0Z';

/** The mark's own colors, for icons and the splash: the blue session's. */
export const MARK_COLORS = {
  light: { paper: '#F3F4F2', quiet: '#CFD2CD', hands: '#2F6BFF' },
  dark: { paper: '#000000', quiet: '#3A3D3D', hands: '#6C9BFF' },
  /** iOS tints it: only lightness matters. */
  tinted: { paper: '#000000', quiet: '#565A5A', hands: '#FFFFFF' },
} as const;
