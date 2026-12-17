import { describe, expect, it } from 'vitest';

import { casesOf, setupOf } from '../cube/cases';
import { toHands } from '../cube/moves';
import { applied, FACES, inverted, parseMoves, SOLVED, turned, type Move } from '../cube/state';
import { isCrossDone, isDone } from './done';

const moves = (text: string) => parseMoves(text)!;
/** With white (U) down in the hands, as everything is trained. */
const onWhite = (made: readonly Move[]) => applied(SOLVED, toHands(made, 'U'));

describe('a cross', () => {
  it('is its four edges, and nothing else of the cube', () => {
    expect(isCrossDone(SOLVED, 'U')).toBe(true);
    // Corners of the face and everything below are out of place.
    const corners = applied(SOLVED, moves("R' D' R D R' D' R D"));
    expect(isCrossDone(corners, 'U')).toBe(true);
    expect(isCrossDone(corners, 'R')).toBe(false);
  });

  it('needs the sides to match: a turned face is not one', () => {
    for (const face of FACES) {
      expect(isCrossDone(turned(SOLVED, face), face)).toBe(false);
      expect(isCrossDone(turned(SOLVED, `${face}2`), face)).toBe(false);
    }
  });

  it('of any color is on some face', () => {
    const onlyDown = applied(SOLVED, moves("U R U' R' U2"));
    expect(FACES.filter((face) => isCrossDone(onlyDown, face))).toEqual(
      FACES.filter((face) => isDone('cross', onlyDown, face)),
    );
    expect(isDone('cross', applied(SOLVED, moves("R U R'")), 'any')).toBe(true);
    expect(isDone('cross', applied(SOLVED, moves('R L U D F B')), 'any')).toBe(false);
  });
});

describe('the first two layers', () => {
  it.each(['f2l', 'f2lFull'] as const)('%s ends with them, whatever is on top', (kind) => {
    for (const item of casesOf('f2l'))
      expect(isDone(kind, onWhite(setupOf(item)), 'U')).toBe(false);
    for (const item of [...casesOf('oll'), ...casesOf('pll')]) {
      expect(isDone(kind, onWhite(setupOf(item)), 'U')).toBe(true);
    }
    expect(isDone(kind, turned(SOLVED, 'D'), 'U')).toBe(true);
  });

  it('is not done with the pair in its slot and another one out', () => {
    const other = onWhite(moves("L' U' L"));
    expect(isDone('f2l', other, 'U')).toBe(false);
  });
});

describe('the last layer', () => {
  it('is oriented when its face is of one color, turned any way', () => {
    for (const item of casesOf('oll'))
      expect(isDone('oll', onWhite(setupOf(item)), 'U')).toBe(false);
    for (const item of casesOf('pll')) {
      for (const turn of ['', 'U', 'U2', "U'"]) {
        expect(isDone('oll', onWhite([...setupOf(item), ...moves(turn)]), 'U')).toBe(true);
      }
    }
  });

  it('is not oriented with the layers below undone', () => {
    // The yellow face is whole, and a white corner is not in its place.
    const corners = onWhite(moves("R U2 R' U' R U' R'"));
    expect(isDone('oll', corners, 'U')).toBe(false);
    expect(isDone('oll', turned(SOLVED, 'U'), 'U')).toBe(false);
  });

  it('is permuted only when the cube is solved, its last turn made', () => {
    expect(isDone('pll', SOLVED, 'U')).toBe(true);
    expect(isDone('pll', turned(SOLVED, 'D'), 'U')).toBe(false);
    for (const item of casesOf('pll')) {
      const start = onWhite(setupOf(item));
      expect(isDone('pll', start, 'U')).toBe(false);
      const algorithm = toHands(item.algorithm, 'U');
      expect(isDone('pll', applied(start, algorithm), 'U')).toBe(true);
      expect(isDone('pll', applied(SOLVED, inverted(algorithm)), 'U')).toBe(false);
    }
  });
});
