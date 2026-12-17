/**
 * Turning the whole cube in the hands. Smart cubes and scrambles always speak of
 * the cube with white up and green in front, while algorithms are written with
 * the cross down: a rotation takes one to the other.
 */

import {
  FACES,
  faceOf,
  moveOf,
  NORMALS,
  PLACES,
  quartersOf,
  type Face,
  type Facelets,
  type Move,
  type Vector,
} from '../state';

/** Where each face goes. */
export type Rotation = Readonly<Record<Face, Face>>;

export const UNTURNED: Rotation = { U: 'U', R: 'R', F: 'F', D: 'D', L: 'L', B: 'B' };

/** The rotation that takes each face to the bottom: for white, a half turn that keeps the front. */
export const TO_BOTTOM: Readonly<Record<Face, Rotation>> = {
  D: UNTURNED,
  U: { U: 'D', D: 'U', R: 'L', L: 'R', F: 'F', B: 'B' },
  F: { F: 'D', D: 'B', B: 'U', U: 'F', R: 'R', L: 'L' },
  B: { B: 'D', D: 'F', F: 'U', U: 'B', R: 'R', L: 'L' },
  R: { R: 'D', D: 'L', L: 'U', U: 'R', F: 'F', B: 'B' },
  L: { L: 'D', D: 'R', R: 'U', U: 'L', F: 'F', B: 'B' },
};

/** A quarter turn around the vertical axis, as a U turn goes. */
const QUARTER_AROUND: Rotation = { U: 'U', D: 'D', F: 'L', L: 'B', B: 'R', R: 'F' };

const mapped = (face: (from: Face) => Face): Rotation => ({
  U: face('U'),
  R: face('R'),
  F: face('F'),
  D: face('D'),
  L: face('L'),
  B: face('B'),
});

/** One rotation and then another. */
export const rotatedThen = (first: Rotation, second: Rotation): Rotation =>
  mapped((face) => second[first[face]]);

export const inverseRotation = (rotation: Rotation): Rotation =>
  mapped((face) => FACES.find((from) => rotation[from] === face)!);

/** The four ways of holding the cube without changing which face is down. */
export const AROUND: readonly Rotation[] = [1, 2, 3].reduce<Rotation[]>(
  (rotations) => [...rotations, rotatedThen(rotations[rotations.length - 1]!, QUARTER_AROUND)],
  [UNTURNED],
);

/** Every way of holding the cube: each face down, and each of its four sides in front. */
export const EVERY_ROTATION: readonly Rotation[] = FACES.flatMap((face) =>
  AROUND.map((around) => rotatedThen(TO_BOTTOM[face], around)),
);

/** The same turns, made on the cube after it is rotated. */
export function rotatedMoves(moves: readonly Move[], rotation: Rotation): Move[] {
  return moves.map((move) => moveOf(rotation[faceOf(move)], quartersOf(move))!);
}

function rotatedVector([x, y, z]: Vector, rotation: Rotation): Vector {
  const right = NORMALS[rotation.R];
  const up = NORMALS[rotation.U];
  const front = NORMALS[rotation.F];
  const along = (axis: 0 | 1 | 2) => x * right[axis] + y * up[axis] + z * front[axis];
  return [along(0), along(1), along(2)];
}

/** A number for each place a sticker may be in. */
const placeNumber = ([x, y, z]: Vector, normal: Vector) =>
  (x + 1) * 9 + (y + 1) * 3 + z + 1 + 27 * (normal[0] + 3 * normal[1] + 9 * normal[2] + 13);
const STICKERS = new Map(
  PLACES.map(({ piece, normal, index }) => [placeNumber(piece, normal), index]),
);

/**
 * The cube rotated and looked at with the usual colors: what `moves` do to a cube,
 * `rotatedMoves` do to the rotated one.
 */
export function rotatedFacelets(facelets: Facelets, rotation: Rotation): Facelets {
  const letters = new Array<Face>(54);
  for (const { index, piece, normal } of PLACES) {
    const target = placeNumber(rotatedVector(piece, rotation), rotatedVector(normal, rotation));
    letters[STICKERS.get(target)!] = rotation[facelets[index] as Face];
  }
  return letters.join('');
}
