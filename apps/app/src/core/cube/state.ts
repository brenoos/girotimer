/**
 * The 3x3 as 54 stickers in the order U R F D L B, each face read left to
 * right and top to bottom as in the flat drawing (the order cube solvers use).
 * A sticker is the letter of the face it belongs to, so a solved cube is
 * "UUUUUUUUURRRRRRRRR…". Centers never move: a smart cube reports every turn
 * with white up and green in front, however it is held.
 */

export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'] as const;
export type Face = (typeof FACES)[number];

/** One turn of one face: "R", "R'" or "R2". */
export type Move = Face | `${Face}'` | `${Face}2`;

/** 54 letters of `Face`, in the order described above. */
export type Facelets = string;

export type Vector = readonly [x: number, y: number, z: number];

export const OPPOSITE: Record<Face, Face> = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };

/** The way each face looks: x to the right, y up, z to the eye. */
export const NORMALS: Record<Face, Vector> = {
  U: [0, 1, 0],
  R: [1, 0, 0],
  F: [0, 0, 1],
  D: [0, -1, 0],
  L: [-1, 0, 0],
  B: [0, 0, -1],
};

/** Each face as it is read in the flat drawing: rightwards and downwards along it. */
export const READING: Record<Face, { right: Vector; down: Vector }> = {
  U: { right: [1, 0, 0], down: [0, 0, 1] },
  R: { right: [0, 0, -1], down: [0, -1, 0] },
  F: { right: [1, 0, 0], down: [0, -1, 0] },
  D: { right: [1, 0, 0], down: [0, 0, -1] },
  L: { right: [0, 0, 1], down: [0, -1, 0] },
  B: { right: [-1, 0, 0], down: [0, -1, 0] },
};

/** Where a sticker sits: the piece it belongs to (coordinates −1, 0, 1) and the way it faces. */
export type Place = { index: number; face: Face; piece: Vector; normal: Vector };

function placesOf(face: Face, faceIndex: number): Place[] {
  const normal = NORMALS[face];
  const { right, down } = READING[face];
  return Array.from({ length: 9 }, (_, cell) => {
    const column = (cell % 3) - 1;
    const row = Math.floor(cell / 3) - 1;
    const along = (axis: 0 | 1 | 2) => normal[axis] + right[axis] * column + down[axis] * row;
    return { index: faceIndex * 9 + cell, face, piece: [along(0), along(1), along(2)], normal };
  });
}

/** The 54 stickers' places, in the order of `Facelets`. */
export const PLACES: readonly Place[] = FACES.flatMap(placesOf);

const keyOf = (piece: Vector, normal: Vector) => `${piece.join()}|${normal.join()}`;
const PLACE_INDEX = new Map(
  PLACES.map(({ index, piece, normal }) => [keyOf(piece, normal), index]),
);

/** The stickers of each piece, by its coordinates: "1,1,1" is the corner of U, R and F. */
export const PIECES: ReadonlyMap<string, readonly number[]> = PLACES.reduce((pieces, place) => {
  const key = place.piece.join();
  return pieces.set(key, [...(pieces.get(key) ?? []), place.index]);
}, new Map<string, readonly number[]>());

/** A quarter turn clockwise of `face`, seen from outside, applied to a vector. */
function quarterTurn(vector: Vector, face: Face): Vector {
  const [x, y, z] = vector;
  // `+ 0` turns −0 into 0, so keys match.
  switch (face) {
    case 'U':
      return [-z + 0, y, x];
    case 'D':
      return [z, y, -x + 0];
    case 'R':
      return [x, z, -y + 0];
    case 'L':
      return [x, -z + 0, y];
    case 'F':
      return [y, -x + 0, z];
    case 'B':
      return [-y + 0, x, z];
  }
}

const dot = (first: Vector, second: Vector) =>
  first[0] * second[0] + first[1] * second[1] + first[2] * second[2];

function sourcesOf(face: Face): number[] {
  const sources = PLACES.map(({ index }) => index);
  for (const { index, piece, normal } of PLACES) {
    if (dot(piece, NORMALS[face]) !== 1) continue;
    const target = PLACE_INDEX.get(keyOf(quarterTurn(piece, face), quarterTurn(normal, face)))!;
    sources[target] = index;
  }
  return sources;
}

/** For each face, where the sticker at each place comes from after a clockwise quarter turn. */
const SOURCES: Record<Face, readonly number[]> = {
  U: sourcesOf('U'),
  R: sourcesOf('R'),
  F: sourcesOf('F'),
  D: sourcesOf('D'),
  L: sourcesOf('L'),
  B: sourcesOf('B'),
};

export const SOLVED: Facelets = FACES.map((face) => face.repeat(9)).join('');

/** How many clockwise quarter turns a move is: 1, 2 or 3. */
export function quartersOf(move: Move): 1 | 2 | 3 {
  return move.endsWith('2') ? 2 : move.endsWith("'") ? 3 : 1;
}

export function faceOf(move: Move): Face {
  return move[0] as Face;
}

/** The move of `face` by `quarters` clockwise quarter turns; null when it goes all the way round. */
export function moveOf(face: Face, quarters: number): Move | null {
  switch (((quarters % 4) + 4) % 4) {
    case 1:
      return face;
    case 2:
      return `${face}2`;
    case 3:
      return `${face}'`;
    default:
      return null;
  }
}

export function inverseOf(move: Move): Move {
  return moveOf(faceOf(move), 4 - quartersOf(move))!;
}

/** The moves that undo `moves`. */
export function inverted(moves: readonly Move[]): Move[] {
  return [...moves].reverse().map(inverseOf);
}

export function isMove(text: string): text is Move {
  return /^[URFDLB]['2]?$/.test(text);
}

/** "R U2 F'" as moves; null when something in it isn't a turn of one face. */
export function parseMoves(text: string): Move[] | null {
  const words = text.trim() === '' ? [] : text.trim().split(/\s+/);
  return words.every(isMove) ? words : null;
}

export function turned(facelets: Facelets, move: Move): Facelets {
  const sources = SOURCES[faceOf(move)];
  let current = facelets;
  for (let quarter = quartersOf(move); quarter > 0; quarter--) {
    let next = '';
    for (let index = 0; index < 54; index++) next += current[sources[index]!];
    current = next;
  }
  return current;
}

export function applied(facelets: Facelets, moves: readonly Move[]): Facelets {
  return moves.reduce(turned, facelets);
}

/** 54 letters, nine of each face, every center in its place. */
export function isFacelets(text: string): text is Facelets {
  if (text.length !== 54) return false;
  return FACES.every(
    (face, faceIndex) =>
      text[faceIndex * 9 + 4] === face &&
      [...text].filter((letter) => letter === face).length === 9,
  );
}

/** Joins turns of the same face that come one after the other: R R → R2, R R' → nothing. */
export function merged(moves: readonly Move[]): Move[] {
  const result: Move[] = [];
  for (const move of moves) {
    const last = result[result.length - 1];
    if (last === undefined || faceOf(last) !== faceOf(move)) {
      result.push(move);
      continue;
    }
    result.pop();
    const joined = moveOf(faceOf(move), quartersOf(last) + quartersOf(move));
    if (joined) result.push(joined);
  }
  return result;
}
