/** Only for the tests of this folder. */

import { PIECES, PLACES, SOLVED, type Face, type Facelets } from '../state';
import type { Random } from './cubies';

/** The same numbers every time (mulberry32). */
export function seeded(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * How far counts are from what was expected, as a number of deviations: chi-square, made
 * normal (Wilson and Hilferty). Beyond 4 it isn't chance.
 */
export function surprise(counts: readonly number[], weights?: readonly number[]): number {
  const total = counts.reduce((sum, count) => sum + count, 0);
  const weight = (weights ?? counts.map(() => 1)).reduce((sum, value) => sum + value, 0);
  const distance = counts.reduce((sum, count, index) => {
    const expected = (total * (weights?.[index] ?? 1)) / weight;
    return sum + (count - expected) ** 2 / expected;
  }, 0);
  const freedom = counts.length - 1;
  const spread = 2 / (9 * freedom);
  return (Math.cbrt(distance / freedom) - (1 - spread)) / Math.sqrt(spread);
}

/** How many times each of `bins` values comes. */
export function counted(bins: number, times: number, value: () => number): number[] {
  const counts = new Array<number>(bins).fill(0);
  for (let time = 0; time < times; time++) counts[value()]!++;
  return counts;
}

const FACE_OF_STICKER = PLACES.map(({ face }) => face);

/** The pieces, by their stickers, that have these many and fit. */
export function piecesWith(
  size: 2 | 3,
  fits: (faces: readonly Face[]) => boolean,
): (readonly number[])[] {
  return [...PIECES.values()].filter(
    (stickers) =>
      stickers.length === size && fits(stickers.map((sticker) => FACE_OF_STICKER[sticker]!)),
  );
}

/** Whether these stickers show what they do on a solved cube. */
export const inPlace = (facelets: Facelets, stickers: readonly number[]) =>
  stickers.every((sticker) => facelets[sticker] === SOLVED[sticker]);
