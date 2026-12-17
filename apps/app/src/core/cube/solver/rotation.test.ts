import { describe, expect, it } from 'vitest';

import { applied, FACES, OPPOSITE, parseMoves, SOLVED, type Move } from '../state';
import { cubiesOf, faceletsOf, randomCubies } from './cubies';
import {
  AROUND,
  EVERY_ROTATION,
  inverseRotation,
  rotatedFacelets,
  rotatedMoves,
  rotatedThen,
  TO_BOTTOM,
  UNTURNED,
} from './rotation';
import { seeded } from './testing';

const moves = (text: string): Move[] => parseMoves(text)!;

describe('turning the whole cube', () => {
  it('has 24 ways of holding it, all different, none of them a mirror', () => {
    const solution = moves("R U R' U' R' F R2 U' R' U' R U R' F'");
    const seen = new Set<string>();
    for (const rotation of EVERY_ROTATION) {
      seen.add(JSON.stringify(rotation));
      expect(new Set(FACES.map((face) => rotation[face])).size).toBe(6);
      for (const face of FACES) expect(rotation[OPPOSITE[face]]).toBe(OPPOSITE[rotation[face]]);
      const rotated = rotatedMoves(solution, rotation);
      expect(applied(SOLVED, [...rotated, ...rotated])).toBe(SOLVED);
      expect(rotatedFacelets(SOLVED, rotation)).toBe(SOLVED);
      expect(rotatedThen(rotation, inverseRotation(rotation))).toEqual(UNTURNED);
    }
    expect(seen.size).toBe(24);
  });

  it('makes the rotated turns on the rotated cube', () => {
    const random = seeded(3);
    const turns = moves("R U2 F' D L B2 U' R2 F");
    for (const rotation of EVERY_ROTATION) {
      const facelets = faceletsOf(randomCubies(random));
      const rotated = rotatedFacelets(facelets, rotation);
      expect(cubiesOf(rotated)).not.toBeNull();
      expect(rotatedFacelets(applied(facelets, turns), rotation)).toBe(
        applied(rotated, rotatedMoves(turns, rotation)),
      );
    }
  });

  it('puts each face down, and white with the front still in front', () => {
    for (const face of FACES) expect(TO_BOTTOM[face][face]).toBe('D');
    expect(TO_BOTTOM.U.F).toBe('F');
    expect(rotatedMoves(moves("R U L' D2 F B'"), TO_BOTTOM.U)).toEqual(moves("L D R' U2 F B'"));
    for (const around of AROUND) expect(around.D).toBe('D');
    expect(AROUND[1]!.F).toBe('L');
  });
});
