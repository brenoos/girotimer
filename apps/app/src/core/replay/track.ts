import { endOf, positionAt, START, type Position, type Replay } from './timeline';

/** A plain track, for a solve that can't be read by its steps. */
export function trackX({ duration }: Replay, { moment, made }: Position, width: number): number {
  // With no time to go by, it's at one end or at the other.
  if (duration <= 0) return made > 0 ? width : 0;
  return (Math.max(0, Math.min(duration, moment)) / duration) * width;
}

export function trackPosition(replay: Replay, x: number, width: number): Position {
  if (width <= 0) return START;
  if (replay.duration <= 0) return x * 2 > width ? endOf(replay) : START;
  return positionAt(replay, Math.round((x / width) * replay.duration));
}

/** A turn's place on the ribbon, and the space to the next one. */
export const RIBBON_CELL = 44;
export const RIBBON_STEP = RIBBON_CELL + 4;

/** As much of the width as whole turns fill, with one in the middle: none is cut at rest. */
export function ribbonWidth(width: number): number {
  const beside = Math.max(0, Math.floor((width - RIBBON_CELL) / 2 / RIBBON_STEP));
  return Math.max(0, Math.min(width, 2 * beside * RIBBON_STEP + RIBBON_CELL));
}

/** How far the ribbon is, so that the last turn made is in the middle (the first, before it). */
export function ribbonOffset(made: number): number {
  return -Math.max(0, made - 1) * RIBBON_STEP || 0;
}

/**
 * The turns worth drawing, from the first to just before the last: those in
 * sight and as many more at each side, for while the ribbon slides.
 */
export function ribbonWindow(count: number, made: number, width: number) {
  const middle = Math.max(0, made - 1);
  const reach = Math.ceil(width / 2 / RIBBON_STEP) + 3;
  return { first: Math.max(0, middle - reach), end: Math.min(count, middle + reach + 1) };
}
