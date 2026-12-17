import { OPPOSITE, PIECES, type Face, type Facelets } from './state';
import { UNKNOWN } from './view';

/** What a drawing shows: the cross alone, the cross and the pairs, or everything. */
export type Mask = 'cross' | 'f2l' | 'all';

/** The cube with the pieces a stage has nothing to do with left unknown. Centers always show. */
export function masked(facelets: Facelets, mask: Mask, cross: Face): string {
  if (mask === 'all') return facelets;
  const shown = [...facelets];
  for (const stickers of PIECES.values()) {
    if (stickers.length === 1) continue;
    const letters = stickers.map((index) => facelets[index]);
    const kept =
      mask === 'cross'
        ? stickers.length === 2 && letters.includes(cross)
        : !letters.includes(OPPOSITE[cross]);
    if (!kept) for (const index of stickers) shown[index] = UNKNOWN;
  }
  return shown.join('');
}
