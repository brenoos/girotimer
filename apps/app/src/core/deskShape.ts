/**
 * Which layout a window gets: the phone's tabs, or the desk (the timer as a
 * stage with a column of times, stats and sessions beside it). The desk turns
 * with a tablet: lying down the column is on the right, standing up it is
 * along the bottom. A phone lying down is neither: it keeps the tabs' timer,
 * alone on the screen. Pure, so the rule is tested apart from React Native.
 */

/** `none`: tabs. `wide`: the column on the right. `upright`: the column along the bottom. */
export type DeskShape = 'none' | 'wide' | 'upright';

/** From this width the web shows the desk instead of tabs, and overlays slide in from the side. */
export const DESK_MIN_WIDTH = 900;
/** From this width the web's desk gives the sessions their own column (the shelf). */
export const SHELF_MIN_WIDTH = 1280;
/**
 * A tablet's window from this width gets the desk; narrower (a side of Split
 * View, Slide Over) it is a phone, with the dock.
 */
export const TABLET_MIN_WIDTH = 700;
/** Touch needs more room per column: the shelf only on the largest tablets lying down. */
export const TABLET_SHELF_MIN_WIDTH = 1340;

/**
 * A window lower than this and wider than tall is a phone lying down: the
 * tallest has 440 px, the lowest tablet 600.
 */
export const LYING_MAX_HEIGHT = 500;
/** A screen whose shorter side is less than this is a phone's. */
export const PHONE_MAX_SIDE = 600;

type Window = {
  width: number;
  height: number;
  web: boolean;
  /** A computer, whose low window is still a window. */
  computer?: boolean;
};

/** A phone lying down: the timer alone, with a number as tall as the screen allows. */
export function isPhoneLying({ width, height, computer = false }: Window): boolean {
  return !computer && width > height && height < LYING_MAX_HEIGHT;
}

/** A phone by its screen, whichever way it is held and however its window is. */
export function isPhoneScreen({ width, height }: { width: number; height: number }): boolean {
  return Math.min(width, height) < PHONE_MAX_SIDE;
}

export function deskShapeFor({ width, height, web, computer }: Window): DeskShape {
  if (isPhoneLying({ width, height, web, computer })) return 'none';
  // A browser is never turned on its side: a wide window is a desk, a narrow one a phone.
  if (web) return width >= DESK_MIN_WIDTH ? 'wide' : 'none';
  if (width < TABLET_MIN_WIDTH) return 'none';
  return width > height && width >= DESK_MIN_WIDTH ? 'wide' : 'upright';
}

/** Whether the desk has a shelf of sessions on its left. Standing up it never does. */
export function hasShelfFor({ width, height, web, computer }: Window): boolean {
  if (deskShapeFor({ width, height, web, computer }) !== 'wide') return false;
  return width >= (web ? SHELF_MIN_WIDTH : TABLET_SHELF_MIN_WIDTH);
}
