import { FACES, OPPOSITE, PIECES, PLACES, SOLVED, type Face, type Facelets } from '../cube/state';
import type { DrillKind } from './types';

/** The face the cross is made on; any of the six, only when the cross is what is trained. */
export type CrossChoice = Face | 'any';

const stickersOf = (fits: (faces: readonly Face[]) => boolean): readonly number[] =>
  [...PIECES.values()]
    .filter((stickers) => fits(stickers.map((index) => PLACES[index]!.face)))
    .flat();

type Layout = { cross: readonly number[]; layers: readonly number[]; top: readonly number[] };

const LAYOUTS = Object.fromEntries(
  FACES.map((cross): [Face, Layout] => [
    cross,
    {
      cross: stickersOf((faces) => faces.length === 2 && faces.includes(cross)),
      layers: stickersOf((faces) => faces.length > 1 && !faces.includes(OPPOSITE[cross])),
      top: PLACES.filter(({ face }) => face === OPPOSITE[cross]).map(({ index }) => index),
    },
  ]),
) as Record<Face, Layout>;

const solvedAt = (facelets: Facelets, indexes: readonly number[]) =>
  indexes.every((index) => facelets[index] === SOLVED[index]);

export const isCrossDone = (facelets: Facelets, cross: CrossChoice): boolean =>
  cross === 'any'
    ? FACES.some((face) => solvedAt(facelets, LAYOUTS[face].cross))
    : solvedAt(facelets, LAYOUTS[cross].cross);

/**
 * Whether what is trained is done. A pair is when it is in its slot and the others
 * are still in theirs, so it and the whole F2L end alike. A PLL takes the last turn
 * of the last layer too, as it does in a solve: the times can be compared.
 */
export function isDone(kind: DrillKind, facelets: Facelets, cross: CrossChoice): boolean {
  if (kind === 'cross') return isCrossDone(facelets, cross);
  if (kind === 'pll') return facelets === SOLVED;
  const { layers, top } = LAYOUTS[cross === 'any' ? 'U' : cross];
  return solvedAt(facelets, layers) && (kind !== 'oll' || solvedAt(facelets, top));
}
