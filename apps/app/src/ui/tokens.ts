/**
 * Design tokens. Every color used by a component comes from here, in a
 * light/dark pair. Components never use color literals.
 *
 * The interface is monochrome (paper and ink). The active session's sticker
 * color is only its dot; what else has color (the mark, charts, a switch on,
 * a selection) is always blue. Times and figures that are good
 * (bests) are always blue, and bad ones (the worst) always red, whatever the
 * session's color: a red session's best mustn't look like its worst.
 */

export type Scheme = 'light' | 'dark';

export type StickerColor = 'white' | 'yellow' | 'red' | 'orange' | 'blue' | 'green';

export const stickerColors: StickerColor[] = ['white', 'yellow', 'red', 'orange', 'blue', 'green'];

export type Palette = {
  paper: string;
  surface: string;
  ink: string;
  graphite: string;
  rule: string;
  /** Ink pressed state and other quiet fills. */
  wash: string;
  /** Elements that sit above `wash`, such as a segmented control's thumb. */
  raised: string;
  /** Active +2 penalty: soft orange tint and its text. */
  plus2Fill: string;
  plus2Text: string;
  /** Active DNF: soft red tint and its text. Also destructive actions. */
  dnfFill: string;
  danger: string;
  /** Dims the screen behind a sheet. */
  scrim: string;
  /** A connected Bluetooth device: the blue people know from their phone. */
  bluetooth: string;
  /** Inspection past the 8 s call. Gold on light paper, where pure yellow fades. */
  warning: string;
  /** The stickers of the mark that the hands leave free, and moves already made. */
  markQuiet: string;
  /** The knob of a switch. */
  knob: string;
  /**
   * The partner store's block, in the store's own purple, and nowhere else:
   * its ground, its button with the words on it, and the coupon's ink.
   */
  partnerWash: string;
  partnerFill: string;
  partnerOnFill: string;
  partnerText: string;
};

export const palettes: Record<Scheme, Palette> = {
  light: {
    paper: '#F3F4F2',
    surface: '#FFFFFF',
    ink: '#000000',
    graphite: '#62676B',
    rule: '#E2E4E0',
    wash: '#E9EAE7',
    raised: '#FFFFFF',
    plus2Fill: '#FCE6D2',
    plus2Text: '#9A3A00',
    dnfFill: '#F8DCDF',
    danger: '#A8182B',
    scrim: 'rgba(0, 0, 0, 0.28)',
    bluetooth: '#007AFF',
    warning: '#B38600',
    markQuiet: '#CFD2CD',
    knob: '#FFFFFF',
    partnerWash: '#EEE9F8',
    partnerFill: '#4B2E8F',
    partnerOnFill: '#FFFFFF',
    partnerText: '#4B2E8F',
  },
  dark: {
    paper: '#000000',
    surface: '#141515',
    ink: '#F3F4F2',
    graphite: '#9A9FA2',
    rule: '#262828',
    wash: '#1C1D1D',
    raised: '#323434',
    plus2Fill: '#3A2312',
    plus2Text: '#FF9A55',
    dnfFill: '#3D1519',
    danger: '#FF6B7C',
    scrim: 'rgba(0, 0, 0, 0.64)',
    bluetooth: '#0A84FF',
    warning: '#FFD500',
    markQuiet: '#3A3D3D',
    knob: '#FFFFFF',
    partnerWash: '#1A142B',
    partnerFill: '#7252D1',
    partnerOnFill: '#FFFFFF',
    partnerText: '#BCA9F7',
  },
};

export type Sticker = {
  /** The color of the sticker itself: dots and swatches. */
  fill: string;
  /**
   * Thin marks, which can't carry an outline: chart lines and their dots, the
   * shelf's bar. The fill, or ink where the fill is outlined.
   */
  line: string;
  /** A variant that reaches 4.5:1 on `paper`, for text such as the best time. */
  text: string;
  /** A breath of the color over `paper`: under the trend line, nowhere else. */
  wash: string;
  /** The track of a switch that is on, under its white knob: the fill, or graphite for white. */
  track: string;
  /** Light stickers need an outline to read against the background. */
  outlined: boolean;
};

/**
 * Sticker colors for the cube preview, identical in both themes and separate
 * from the app's accent colors. Vivid, because they sit on a dark body: every
 * one reaches 3:1 there. Red stays dark and orange leans yellow, so the two
 * don't blur on small stickers.
 */
export const cubeFaceColors: Record<StickerColor, string> = {
  white: '#FFFFFF',
  yellow: '#FFE01A',
  red: '#D9142B',
  orange: '#FF9020',
  blue: '#1A66FF',
  green: '#0FBF63',
};

/**
 * csTimer colors of the other puzzles (megaminx faces, clock dials and
 * pins), matched to `cubeFaceColors`.
 */
export const puzzleColors: Record<string, string> = {
  // Megaminx
  '#dd0000': '#D9142B',
  '#ff8833': '#FF9020',
  '#ffcc00': '#FFD21A',
  '#ffffbb': '#FFF3B0',
  '#0000bb': '#1A66FF',
  '#88ddff': '#7FD4FF',
  '#006600': '#0A8F4A',
  '#77ee00': '#8BE03A',
  '#8811ff': '#8A4DFF',
  '#ff99ff': '#FF94DC',
  '#999999': '#A6A9AC',
  // Clock: front dials, back dials, raised pins
  '#37b': '#24466E',
  '#5cf': '#8DC3E6',
  '#850': '#5B3B1C',
};

/** The puzzle's body, behind its stickers in the preview. */
export const puzzleBody = '#1B1C1D';

/** A sticker whose color doesn't matter, on a cube that shows only some pieces. */
export const puzzleUnknown = '#3A3D3D';

export const stickers: Record<Scheme, Record<StickerColor, Sticker>> = {
  light: {
    white: {
      fill: '#FFFFFF',
      line: '#000000',
      text: '#000000',
      wash: '#DBDCDA',
      track: '#62676B',
      outlined: true,
    },
    yellow: {
      fill: '#FFC72E',
      line: '#FFC72E',
      text: '#7A5C00',
      wash: '#F4F0DE',
      track: '#FFC72E',
      outlined: false,
    },
    red: {
      fill: '#E0334B',
      line: '#E0334B',
      text: '#B8203A',
      wash: '#F1E1E1',
      track: '#E0334B',
      outlined: false,
    },
    orange: {
      fill: '#FF7A1A',
      line: '#FF7A1A',
      text: '#A84300',
      wash: '#F4E8DC',
      track: '#FF7A1A',
      outlined: false,
    },
    blue: {
      fill: '#2F6BFF',
      line: '#2F6BFF',
      text: '#1E55DB',
      wash: '#DFE6F3',
      track: '#2F6BFF',
      outlined: false,
    },
    green: {
      fill: '#0E9C67',
      line: '#0E9C67',
      text: '#08704A',
      wash: '#DCEBE4',
      track: '#0E9C67',
      outlined: false,
    },
  },
  dark: {
    white: {
      fill: '#FFFFFF',
      line: '#FFFFFF',
      text: '#FFFFFF',
      wash: '#292929',
      track: '#9A9FA2',
      outlined: false,
    },
    yellow: {
      fill: '#FFD34D',
      line: '#FFD34D',
      text: '#FFD34D',
      wash: '#29220C',
      track: '#FFD34D',
      outlined: false,
    },
    red: {
      fill: '#FF6678',
      line: '#FF6678',
      text: '#FF6678',
      wash: '#291013',
      track: '#FF6678',
      outlined: false,
    },
    orange: {
      fill: '#FF8A3D',
      line: '#FF8A3D',
      text: '#FF8A3D',
      wash: '#29160A',
      track: '#FF8A3D',
      outlined: false,
    },
    blue: {
      fill: '#6C9BFF',
      line: '#6C9BFF',
      text: '#6C9BFF',
      wash: '#111929',
      track: '#6C9BFF',
      outlined: false,
    },
    green: {
      fill: '#3DD598',
      line: '#3DD598',
      text: '#3DD598',
      wash: '#0A2218',
      track: '#3DD598',
      outlined: false,
    },
  },
};

/** What good times and figures wear (bests), and bad ones (the worst), in every session. */
export const GOOD: StickerColor = 'blue';
export const BAD: StickerColor = 'red';

/** 4pt grid. */
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 18,
  pill: 999,
} as const;

/** Manrope only. Each weight is a separate family name on native. */
export const fonts = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
} as const;

/**
 * Type scale. `tabular` sets tabular figures so numbers keep their width
 * while the timer runs.
 */
export const type = {
  timer: { fontFamily: fonts.semibold, fontSize: 96, lineHeight: 104, letterSpacing: -3 },
  timerLarge: { fontFamily: fonts.semibold, fontSize: 132, lineHeight: 140, letterSpacing: -4 },
  /** The number on the desk layout (web, wide screens), where it's the whole stage. */
  timerDesk: { fontFamily: fonts.semibold, fontSize: 184, lineHeight: 192, letterSpacing: -6 },
  timerDeskLarge: { fontFamily: fonts.semibold, fontSize: 232, lineHeight: 240, letterSpacing: -8 },
  display: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 40, letterSpacing: -0.8 },
  statistic: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  title: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  /** A row that stands above the others: the account in Settings. */
  lead: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 26, letterSpacing: -0.2 },
  body: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  caption: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, letterSpacing: 0.1 },
} as const;

export type TypeVariant = keyof typeof type;

export const motion = {
  /** Short transitions that answer a touch. */
  quick: 140,
  base: 220,
  /** Panels and sheets entering or folding (overlays, bottom sheets, desk columns). */
  enter: 300,
  /** The curve of what enters or folds: off at once, long to settle. */
  easeEnter: [0.2, 0, 0, 1],
  /** The curve of a sheet or side panel closing: it gathers speed and goes. */
  easeExit: [0.3, 0, 1, 1],
  /** The quarter turn of the mark's hands: a new scramble, a new session, a sync. */
  turn: 320,
  /** The turn passes its mark a little and settles. */
  turnCurve: [0.3, 1.25, 0.4, 1],
} as const;

/** Repeated minimum sizes shared across components. */
export const size = {
  /** Minimum width of compact action pills (timer penalty/delete controls and training pills). */
  pillMinimumWidth: 52,
  /** The timer header's buttons (zen, Bluetooth, account): side by side, no slop between them. */
  headerButton: 48,
  headerIcon: 26,
  /** The lotus fills less of its grid than the other icons: drawn larger, it looks their size. */
  headerZenGlyph: 32,
  /** The most the timer's number gets lying down, on a phone and on a tablet (`numberForHeight`). */
  numberLying: 216,
  numberLyingLarge: 340,
} as const;

/** Content never stretches wider than this on tablets and desktop. */
export const maximumContentWidth = 720;
/** The timer on the desk's stage, and the column under it on a tablet standing up. */
export const stageContentWidth = 920;
