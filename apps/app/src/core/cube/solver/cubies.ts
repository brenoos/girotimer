/**
 * The cube as pieces instead of stickers: what is in each place and how it is
 * turned, as numbers a solver can work with. The order of the pieces is the one
 * every two-phase solver uses: first the upper layer, then the lower one, then
 * the four edges between them.
 */

import {
  applied,
  FACES,
  isFacelets,
  NORMALS,
  PIECES,
  SOLVED,
  type Face,
  type Facelets,
  type Vector,
} from '../state';

export type Cubies = {
  /** By place: the corner in it, plus 8 for each third of a turn clockwise it is twisted. */
  corners: Uint8Array;
  /** By place: twice the edge in it, plus 1 if it is flipped. */
  edges: Uint8Array;
};

/** Gives numbers from 0 up to, not including, 1. */
export type Random = () => number;

/** The faces of each corner, clockwise from the one that is up or down. */
export const CORNER_FACES: readonly (readonly [Face, Face, Face])[] = [
  ['U', 'R', 'F'],
  ['U', 'F', 'L'],
  ['U', 'L', 'B'],
  ['U', 'B', 'R'],
  ['D', 'F', 'R'],
  ['D', 'L', 'F'],
  ['D', 'B', 'L'],
  ['D', 'R', 'B'],
];

/** The faces of each edge; the first is the one a flip is told by. */
export const EDGE_FACES: readonly (readonly [Face, Face])[] = [
  ['U', 'R'],
  ['U', 'F'],
  ['U', 'L'],
  ['U', 'B'],
  ['D', 'R'],
  ['D', 'F'],
  ['D', 'L'],
  ['D', 'B'],
  ['F', 'R'],
  ['F', 'L'],
  ['B', 'L'],
  ['B', 'R'],
];

/** Where the stickers of a piece are among the 54, in the order of its faces. */
function stickersOf(faces: readonly Face[]): number[] {
  const along = (axis: 0 | 1 | 2) => faces.reduce((sum, face) => sum + NORMALS[face][axis], 0);
  const piece: Vector = [along(0), along(1), along(2)];
  const stickers = PIECES.get(piece.join())!;
  return faces.map((face) =>
    stickers.find((sticker) => Math.floor(sticker / 9) === FACES.indexOf(face))!,
  );
}

const CORNER_STICKERS = CORNER_FACES.map(stickersOf);
const EDGE_STICKERS = EDGE_FACES.map(stickersOf);

/** What each reading of a corner's three letters is: "URF" the first one, "FUR" it twisted once. */
const CORNER_READINGS = new Map<string, number>();
CORNER_FACES.forEach(([first, second, third], corner) => {
  CORNER_READINGS.set(first + second + third, corner);
  CORNER_READINGS.set(third + first + second, corner | 8);
  CORNER_READINGS.set(second + third + first, corner | 16);
});
const EDGE_READINGS = new Map<string, number>();
EDGE_FACES.forEach(([first, second], edge) => {
  EDGE_READINGS.set(first + second, edge << 1);
  EDGE_READINGS.set(second + first, (edge << 1) | 1);
});

export function solvedCubies(): Cubies {
  return {
    corners: Uint8Array.from({ length: 8 }, (_, corner) => corner),
    edges: Uint8Array.from({ length: 12 }, (_, edge) => edge << 1),
  };
}

/** 1 if the permutation is odd: made of an odd number of swaps. */
export function parityOf(permutation: ArrayLike<number>): 0 | 1 {
  let swaps = 0;
  for (let later = 1; later < permutation.length; later++)
    for (let earlier = 0; earlier < later; earlier++)
      if (permutation[earlier]! > permutation[later]!) swaps++;
  return (swaps & 1) as 0 | 1;
}

const parityOfCorners = (corners: Uint8Array) => parityOf(corners.map((corner) => corner & 7));
const parityOfEdges = (edges: Uint8Array) => parityOf(edges.map((edge) => edge >> 1));

/** The pieces of a cube, as they are read; null if some piece doesn't exist or is there twice. */
function readCubies(facelets: Facelets): Cubies | null {
  const cubies = solvedCubies();
  let cornersSeen = 0;
  for (let place = 0; place < 8; place++) {
    const [first, second, third] = CORNER_STICKERS[place]!;
    const reading = facelets[first!]! + facelets[second!]! + facelets[third!]!;
    const corner = CORNER_READINGS.get(reading);
    if (corner === undefined) return null;
    cubies.corners[place] = corner;
    cornersSeen |= 1 << (corner & 7);
  }
  let edgesSeen = 0;
  for (let place = 0; place < 12; place++) {
    const [first, second] = EDGE_STICKERS[place]!;
    const edge = EDGE_READINGS.get(facelets[first!]! + facelets[second!]!);
    if (edge === undefined) return null;
    cubies.edges[place] = edge;
    edgesSeen |= 1 << (edge >> 1);
  }
  return cornersSeen === 0xff && edgesSeen === 0xfff ? cubies : null;
}

/** Whether turns alone can get there: no lone twisted corner, flipped edge or swapped pair. */
export function isPossible({ corners, edges }: Cubies): boolean {
  const twists = corners.reduce((sum, corner) => sum + (corner >> 3), 0);
  const flips = edges.reduce((sum, edge) => sum + (edge & 1), 0);
  return twists % 3 === 0 && flips % 2 === 0 && parityOfCorners(corners) === parityOfEdges(edges);
}

/** The pieces of a cube; null if no turns lead to it from a solved one. */
export function cubiesOf(facelets: Facelets): Cubies | null {
  const cubies = isFacelets(facelets) ? readCubies(facelets) : null;
  return cubies && isPossible(cubies) ? cubies : null;
}

export function faceletsOf({ corners, edges }: Cubies): Facelets {
  const letters: string[] = [...SOLVED];
  for (let place = 0; place < 8; place++) {
    const faces = CORNER_FACES[corners[place]! & 7]!;
    const twist = corners[place]! >> 3;
    for (let side = 0; side < 3; side++)
      letters[CORNER_STICKERS[place]![(side + twist) % 3]!] = faces[side]!;
  }
  for (let place = 0; place < 12; place++) {
    const faces = EDGE_FACES[edges[place]! >> 1]!;
    const flip = edges[place]! & 1;
    for (let side = 0; side < 2; side++)
      letters[EDGE_STICKERS[place]![side ^ flip]!] = faces[side]!;
  }
  return letters.join('');
}

/** `product` becomes `first` followed by `second`, corners only. */
export function multiplyCorners(first: Cubies, second: Cubies, product: Cubies): void {
  for (let place = 0; place < 8; place++) {
    const from = second.corners[place]!;
    const corner = first.corners[from & 7]!;
    product.corners[place] = (corner & 7) | ((((corner >> 3) + (from >> 3)) % 3) << 3);
  }
}

/** `product` becomes `first` followed by `second`, edges only. */
export function multiplyEdges(first: Cubies, second: Cubies, product: Cubies): void {
  for (let place = 0; place < 12; place++) {
    const from = second.edges[place]!;
    product.edges[place] = first.edges[from >> 1]! ^ (from & 1);
  }
}

/** The cube that undoes another: the same turns, backwards. */
export function inverseCubies({ corners, edges }: Cubies): Cubies {
  const inverse = solvedCubies();
  for (let place = 0; place < 8; place++) {
    const corner = corners[place]!;
    inverse.corners[corner & 7] = place | (((3 - (corner >> 3)) % 3) << 3);
  }
  for (let place = 0; place < 12; place++) {
    const edge = edges[place]!;
    inverse.edges[edge >> 1] = (place << 1) | (edge & 1);
  }
  return inverse;
}

/**
 * The 18 turns as cubes. They are numbered by face, in the order of `FACES`,
 * three for each: 3 × face, plus 0 for a quarter turn, 1 for half, 2 for backwards.
 */
export const TURNS: readonly Cubies[] = FACES.flatMap((face) =>
  ([face, `${face}2`, `${face}'`] as const).map((move) => readCubies(applied(SOLVED, [move]))!),
);

export function randomBelow(random: Random, count: number): number {
  return Math.floor(random() * count);
}

function swap(list: number[] | Uint8Array, first: number, second: number): void {
  const value = list[first]!;
  list[first] = list[second]!;
  list[second] = value;
}

/** Mixes a list in place, every order as likely as any other. */
function shuffle(list: number[], random: Random): void {
  for (let last = list.length - 1; last > 0; last--)
    swap(list, last, randomBelow(random, last + 1));
}

/**
 * Puts the corners and the edges listed in the places listed, in any order and
 * turned any way, all equally likely among the ones turns can get to. Whatever is
 * in the other places stays, and counts for the twist, the flip and the parity.
 */
export function scatter(
  cubies: Cubies,
  random: Random,
  cornerPlaces: readonly number[],
  edgePlaces: readonly number[],
): void {
  const { corners, edges } = cubies;
  const cornerPieces = cornerPlaces.map((place) => corners[place]! & 7);
  const edgePieces = edgePlaces.map((place) => edges[place]! >> 1);
  shuffle(cornerPieces, random);
  shuffle(edgePieces, random);
  cornerPlaces.forEach((place, index) => {
    corners[place] = cornerPieces[index]! | (randomBelow(random, 3) << 3);
  });
  edgePlaces.forEach((place, index) => {
    edges[place] = (edgePieces[index]! << 1) | randomBelow(random, 2);
  });
  settle(cubies, cornerPlaces, edgePlaces);
}

/** Corrects the twist of one corner and the flip of one edge, and swaps two pieces, if it has to. */
function settle(
  { corners, edges }: Cubies,
  cornerPlaces: readonly number[],
  edgePlaces: readonly number[],
): void {
  const [firstCorner, secondCorner] = cornerPlaces;
  if (firstCorner !== undefined) {
    const twists = corners.reduce((sum, corner) => sum + (corner >> 3), 0);
    const corner = corners[firstCorner]!;
    corners[firstCorner] = (corner & 7) | ((((corner >> 3) + 24 - twists) % 3) << 3);
  }
  const [firstEdge, secondEdge] = edgePlaces;
  if (firstEdge !== undefined) {
    const flips = edges.reduce((sum, edge) => sum + (edge & 1), 0);
    edges[firstEdge] = edges[firstEdge]! ^ (flips & 1);
  }
  if (parityOfCorners(corners) === parityOfEdges(edges)) return;
  if (firstEdge !== undefined && secondEdge !== undefined) swap(edges, firstEdge, secondEdge);
  else if (firstCorner !== undefined && secondCorner !== undefined)
    swap(corners, firstCorner, secondCorner);
}

const EVERY_CORNER = Array.from({ length: 8 }, (_, corner) => corner);
const EVERY_EDGE = Array.from({ length: 12 }, (_, edge) => edge);

/** Any of the 43 252 003 274 489 856 000 cubes, all equally likely. */
export function randomCubies(random: Random): Cubies {
  const cubies = solvedCubies();
  scatter(cubies, random, EVERY_CORNER, EVERY_EDGE);
  return cubies;
}
