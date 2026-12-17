/**
 * The numbers the solver knows a cube by, and the symmetries that let it keep one
 * cube for each group of up to sixteen that look the same turned or mirrored.
 *
 * Ported from Shuang Chen's min2phase (MIT). Copyright (c) 2023 Chen Shuang.
 */

import { FACES, type Face } from '../state';
import {
  CORNER_FACES,
  EDGE_FACES,
  inverseCubies,
  multiplyCorners,
  multiplyEdges,
  solvedCubies,
  TURNS,
  type Cubies,
} from './cubies';

export const TURN_COUNT = 18;
/** The turns of the second phase: any of U and D, only half turns of the others. */
export const LATE_TURN_COUNT = 10;
export const FLIP_COUNT = 2048;
export const TWIST_COUNT = 2187;
/** Which four places the edges of the middle layer are in. */
export const SLICE_COUNT = 495;
export const PERMUTATION_COUNT = 40320;
/** The orders of the four edges of the middle layer, once they are in it. */
export const MIDDLE_COUNT = 24;
/** Which four corners are in the upper layer, twice: for each parity of their permutation. */
export const COMBINATION_COUNT = 140;
/** How many groups of symmetric flips, twists and permutations there are. */
export const FLIP_CLASSES = 336;
export const TWIST_CLASSES = 324;
export const PERMUTATION_CLASSES = 2768;

/** The turns of the second phase first, then the others, by their usual number. */
export const LATE_TURNS = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16, 3, 5, 6, 8, 12, 14, 15, 17];
export const LATE_INDEX = LATE_TURNS.map((_, turn) => LATE_TURNS.indexOf(turn));
/** Of the ten turns of the second phase, the ones that change the corners' parity. */
const ODD_LATE_TURNS = 0b0010100101;

// Permutations, combinations and orientations as numbers.

/** Numbers the order of `length` values below it, from 0. */
function rankOf(values: ArrayLike<number>, shift: number, length: number): number {
  let rank = 0;
  for (let index = 0; index < length; index++) {
    let smaller = 0;
    for (let later = index + 1; later < length; later++)
      if (values[later]! >> shift < values[index]! >> shift) smaller++;
    rank = rank * (length - index) + smaller;
  }
  return rank;
}

/** The order a number of `rankOf` stands for. */
function unranked(rank: number, length: number): number[] {
  const digits: number[] = [];
  let rest = rank;
  for (let base = 1; base <= length; base++) {
    digits.unshift(rest % base);
    rest = Math.floor(rest / base);
  }
  const left = Array.from({ length }, (_, value) => value);
  return digits.map((digit) => left.splice(digit, 1)[0]!);
}

/** Parity of the permutation a number of `rankOf` stands for. */
function parityOfRank(rank: number, length: number): number {
  let parity = 0;
  let rest = rank;
  for (let base = 1; base <= length; base++) {
    parity ^= rest % base;
    rest = Math.floor(rest / base);
  }
  return parity & 1;
}

/** How many ways there are of choosing `chosen` out of `total`. */
function choose(total: number, chosen: number): number {
  let ways = 1;
  for (let index = 0; index < chosen; index++) ways = (ways * (total - index)) / (index + 1);
  return total < chosen ? 0 : ways;
}

/** [total][chosen], flat: 5 for each total. */
const CHOICES = Uint16Array.from({ length: 13 * 5 }, (_, index) =>
  choose(Math.floor(index / 5), index % 5),
);

export function flipOf({ edges }: Cubies): number {
  let flip = 0;
  for (let place = 0; place < 11; place++) flip = (flip << 1) | (edges[place]! & 1);
  return flip;
}

function setFlip({ edges }: Cubies, flip: number): void {
  let parity = 0;
  for (let place = 10; place >= 0; place--) {
    const bit = (flip >> (10 - place)) & 1;
    parity ^= bit;
    edges[place] = (edges[place]! & ~1) | bit;
  }
  edges[11] = (edges[11]! & ~1) | parity;
}

export function twistOf({ corners }: Cubies): number {
  let twist = 0;
  for (let place = 0; place < 7; place++) twist = twist * 3 + (corners[place]! >> 3);
  return twist;
}

function setTwist({ corners }: Cubies, twist: number): void {
  let rest = twist;
  let total = 0;
  for (let place = 6; place >= 0; place--) {
    const third = rest % 3;
    total += third;
    rest = Math.floor(rest / 3);
    corners[place] = (corners[place]! & 7) | (third << 3);
  }
  corners[7] = (corners[7]! & 7) | (((15 - total) % 3) << 3);
}

/** Where the four pieces of a group are, whatever their order. */
function combinationOf(pieces: Uint8Array, shift: number, group: number): number {
  let combination = 0;
  let missing = 4;
  for (let place = pieces.length - 1; place >= 0; place--) {
    if (((pieces[place]! >> shift) & 12) !== group) continue;
    combination += CHOICES[place * 5 + missing]!;
    missing--;
  }
  return combination;
}

/** The order of the pieces with the four of a group in the places a number stands for. */
function ofCombination(combination: number, length: number, group: number): number[] {
  const pieces = new Array<number>(length);
  let rest = combination;
  let missing = 4;
  let filler = length - 1;
  for (let place = length - 1; place >= 0; place--) {
    const ways = CHOICES[place * 5 + missing]!;
    if (missing > 0 && rest >= ways) {
      rest -= ways;
      missing--;
      pieces[place] = missing | group;
    } else {
      if ((filler & 12) === group) filler -= 4;
      pieces[place] = filler--;
    }
  }
  return pieces;
}

export function sliceOf({ edges }: Cubies): number {
  return SLICE_COUNT - 1 - combinationOf(edges, 1, 8);
}

export function cornerOrderOf({ corners }: Cubies): number {
  return rankOf(
    corners.map((corner) => corner & 7),
    0,
    8,
  );
}

export function edgeOrderOf({ edges }: Cubies): number {
  return rankOf(edges, 1, 8);
}

export function middleOrderOf({ edges }: Cubies): number {
  return rankOf(edges.subarray(8), 1, 4);
}

const withCorners = (pieces: readonly number[]): Cubies => ({
  ...solvedCubies(),
  corners: Uint8Array.from(pieces),
});
const withEdges = (pieces: readonly number[]): Cubies => ({
  ...solvedCubies(),
  edges: Uint8Array.from(pieces, (piece) => piece << 1),
});

// Symmetries.

type FaceMap = Record<Face, Face>;

const QUARTER: FaceMap = { U: 'U', D: 'D', R: 'B', B: 'L', L: 'F', F: 'R' };
const MIRROR: FaceMap = { U: 'U', D: 'D', R: 'L', L: 'R', F: 'F', B: 'B' };
const HALF: FaceMap = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'F', B: 'B' };
/** A third of a turn around the corner of U, R and F, and the opposite way. */
const THIRD: FaceMap = { U: 'F', F: 'R', R: 'U', D: 'B', B: 'L', L: 'D' };
const THIRD_BACK: FaceMap = { U: 'R', R: 'F', F: 'U', D: 'L', L: 'B', B: 'D' };

const sameFaces = (first: readonly Face[], second: readonly Face[]) =>
  first.every((face) => second.includes(face));

/**
 * A turn of the whole cube (or a mirror) as pieces: each place holds the one whose
 * faces `map` gives. A mirrored corner is marked with 24, three more twists.
 */
function cubiesOfMap(map: FaceMap, mirrored: boolean): Cubies {
  const corners = CORNER_FACES.map((faces) => {
    const seen = faces.map((face) => map[face]);
    const corner = CORNER_FACES.findIndex((candidate) => sameFaces(candidate, seen));
    const twist = seen.findIndex((face) => face === 'U' || face === 'D');
    return corner | ((twist + (mirrored ? 3 : 0)) << 3);
  });
  const edges = EDGE_FACES.map((faces) => {
    const seen = faces.map((face) => map[face]);
    const edge = EDGE_FACES.findIndex((candidate) => sameFaces(candidate, seen));
    return (edge << 1) | (EDGE_FACES[edge]![0] === seen[0] ? 0 : 1);
  });
  return { corners: Uint8Array.from(corners), edges: Uint8Array.from(edges) };
}

const THIRD_TURN = cubiesOfMap(THIRD, false);
const THIRD_TURN_BACK = cubiesOfMap(THIRD_BACK, false);

/** The same cube seen a third of a turn around: solving one solves the other. */
export function seenAround(cubies: Cubies): Cubies {
  const half = solvedCubies();
  const whole = solvedCubies();
  multiplyCorners(THIRD_TURN_BACK, cubies, half);
  multiplyEdges(THIRD_TURN_BACK, cubies, half);
  multiplyCorners(half, THIRD_TURN, whole);
  multiplyEdges(half, THIRD_TURN, whole);
  return whole;
}

/** For each of the three ways of looking, the turn that a turn made there really is. */
export const SEEN_TURNS: readonly (readonly number[])[] = [null, THIRD, THIRD_BACK].map((map) =>
  TURNS.map((_, turn) => {
    const face = FACES[Math.floor(turn / 3)]!;
    return FACES.indexOf(map ? map[face] : face) * 3 + (turn % 3);
  }),
);

/** Like `multiplyCorners`, but a twist counts the other way in a mirror. */
function multiplyMirrored(first: Cubies, second: Cubies, product: Cubies): void {
  for (let place = 0; place < 8; place++) {
    const from = second.corners[place]!;
    const corner = first.corners[from & 7]!;
    const twistFirst = corner >> 3;
    const twistSecond = from >> 3;
    const sum = twistFirst + (twistFirst < 3 ? twistSecond : 6 - twistSecond);
    const mirrored = twistFirst < 3 === twistSecond < 3 ? 0 : 3;
    product.corners[place] = (corner & 7) | (((sum % 3) + mirrored) << 3);
  }
}

/** The sixteen symmetries that keep the upper and lower faces so, from `sixteen[index]`. */
function makeSymmetries(): Cubies[] {
  let current = solvedCubies();
  const followedBy = (next: Cubies) => {
    const product = solvedCubies();
    multiplyMirrored(current, next, product);
    multiplyEdges(current, next, product);
    current = product;
  };
  const quarter = cubiesOfMap(QUARTER, false);
  const mirror = cubiesOfMap(MIRROR, true);
  const half = cubiesOfMap(HALF, false);
  return Array.from({ length: 16 }, (_, index) => {
    const symmetry = current;
    followedBy(quarter);
    if (index % 4 === 3) followedBy(mirror);
    if (index % 8 === 7) followedBy(half);
    return symmetry;
  });
}

const SYMMETRIES = makeSymmetries();
const SYMMETRY_KEYS = SYMMETRIES.map(({ corners }) => corners.join());

/** [first][second], flat: the symmetry that one followed by the other is. */
export const SYMMETRY_PRODUCT = new Uint8Array(256);
/** [product][second], flat: the symmetry that followed by `second` gives `product`. */
export const SYMMETRY_QUOTIENT = new Uint8Array(256);
for (let first = 0; first < 16; first++)
  for (let second = 0; second < 16; second++) {
    const both = solvedCubies();
    multiplyMirrored(SYMMETRIES[first]!, SYMMETRIES[second]!, both);
    const product = SYMMETRY_KEYS.indexOf(both.corners.join());
    SYMMETRY_PRODUCT[(first << 4) | second] = product;
    SYMMETRY_QUOTIENT[(product << 4) | second] = first;
  }
const INVERSE_SYMMETRIES = SYMMETRIES.map((_, index) => SYMMETRIES[SYMMETRY_QUOTIENT[index]!]!);

/** A cube seen through a symmetry, corners only. */
function conjugateCorners({ corners }: Cubies, symmetry: number, result: Cubies): void {
  const inverse = INVERSE_SYMMETRIES[symmetry]!.corners;
  const through = SYMMETRIES[symmetry]!.corners;
  for (let place = 0; place < 8; place++) {
    const corner = corners[through[place]! & 7]!;
    const seen = inverse[corner & 7]!;
    const twist = corner >> 3;
    result.corners[place] = (seen & 7) | ((seen >> 3 < 3 ? twist : (3 - twist) % 3) << 3);
  }
}

/** A cube seen through a symmetry, edges only. */
function conjugateEdges({ edges }: Cubies, symmetry: number, result: Cubies): void {
  const inverse = INVERSE_SYMMETRIES[symmetry]!.edges;
  const through = SYMMETRIES[symmetry]!.edges;
  for (let place = 0; place < 12; place++) {
    const from = through[place]!;
    const edge = edges[from >> 1]!;
    result.edges[place] = inverse[edge >> 1]! ^ (edge & 1) ^ (from & 1);
  }
}

/** [symmetry][turn], flat, 18 for each: the turn that a turn is, seen through a symmetry. */
export const SYMMETRIC_TURN = new Uint8Array(16 * TURN_COUNT);
/** The same for the ten turns of the second phase, by their place in `LATE_TURNS`, 16 for each. */
export const SYMMETRIC_LATE_TURN = new Uint8Array(LATE_TURN_COUNT * 16);
const TURN_KEYS = TURNS.map(({ corners }) => corners.join());
for (let symmetry = 0; symmetry < 16; symmetry++)
  for (let turn = 0; turn < TURN_COUNT; turn++) {
    const seen = solvedCubies();
    conjugateCorners(TURNS[turn]!, SYMMETRY_QUOTIENT[symmetry]!, seen);
    const symmetric = TURN_KEYS.indexOf(seen.corners.join());
    SYMMETRIC_TURN[symmetry * TURN_COUNT + turn] = symmetric;
    const late = LATE_INDEX[turn]!;
    if (late < LATE_TURN_COUNT)
      SYMMETRIC_LATE_TURN[(late << 4) | symmetry] = LATE_INDEX[symmetric]!;
  }
/** [turn][symmetry], flat, 8 for each: `SYMMETRIC_TURN` for the eight that flips and twists use. */
export const SYMMETRIC_TURN_OF_EIGHT = Uint8Array.from(
  { length: TURN_COUNT * 8 },
  (_, index) => SYMMETRIC_TURN[(index & 7) * 2 * TURN_COUNT + (index >> 3)]!,
);

/** Corners and edges see the same symmetry of a permutation under different numbers. */
export const edgeToCornerSymmetry = (index: number) =>
  index ^ ((0x00dddd00 >> ((index & 15) << 1)) & 3);

// The tables that say where each turn leads.

/** A step of the preparation that can be done a few rows at a time. */
export type Job = { count: number; grain: number; run: (from: number, to: number) => void };

export type Coordinates = ReturnType<typeof createCoordinates>;

/** A job that fills `rows`, one row of the table at a time. */
const perRow = (count: number, grain: number, fill: (row: number) => void): Job => ({
  count,
  grain,
  run: (from, to) => {
    for (let row = from; row < to; row++) fill(row);
  },
});

/** The tables, empty, and the jobs that fill them, to be done in order. */
export function createCoordinates() {
  /** Raw number → class and symmetry, as `class << 3 | symmetry` (`<< 4` for permutations). */
  const flipClassOf = new Uint16Array(FLIP_COUNT);
  const twistClassOf = new Uint16Array(TWIST_COUNT);
  const orderClassOf = new Uint16Array(PERMUTATION_COUNT);
  /** Class and symmetry → raw flip. */
  const flipOfClass = new Uint16Array(FLIP_CLASSES * 8);
  /** Class → the first raw number in it. */
  const flips = new Uint16Array(FLIP_CLASSES);
  const twists = new Uint16Array(TWIST_CLASSES);
  const orders = new Uint16Array(PERMUTATION_CLASSES);
  /** Class → the symmetries that don't change it, a bit for each. */
  const flipSymmetries = new Uint16Array(FLIP_CLASSES);
  const twistSymmetries = new Uint16Array(TWIST_CLASSES);
  const orderSymmetries = new Uint16Array(PERMUTATION_CLASSES);
  /** Class and symmetry of the inverse of the first permutation of a class. */
  const inverseOrder = new Uint16Array(PERMUTATION_CLASSES);
  const inverseMiddle = new Uint8Array(MIDDLE_COUNT);
  /** Permutation class → which corners are up, plus 70 if it is odd. */
  const combinationOfOrder = new Uint8Array(PERMUTATION_CLASSES);

  const flipAfter = new Uint16Array(FLIP_CLASSES * TURN_COUNT);
  const twistAfter = new Uint16Array(TWIST_CLASSES * TURN_COUNT);
  const sliceAfter = new Uint16Array(SLICE_COUNT * TURN_COUNT);
  const cornerAfter = new Uint16Array(PERMUTATION_CLASSES * LATE_TURN_COUNT);
  const edgeAfter = new Uint16Array(PERMUTATION_CLASSES * LATE_TURN_COUNT);
  const middleAfter = new Uint16Array(MIDDLE_COUNT * LATE_TURN_COUNT);
  const combinationAfter = new Uint16Array(COMBINATION_COUNT * LATE_TURN_COUNT);
  /** [number][symmetry], flat: the number seen through a symmetry. */
  const sliceSeen = new Uint16Array(SLICE_COUNT * 8);
  const middleSeen = new Uint16Array(MIDDLE_COUNT * 16);
  const combinationSeen = new Uint16Array(COMBINATION_COUNT * 16);

  const cubies = solvedCubies();
  const result = solvedCubies();
  const twistClass = () => twistClassOf[twistOf(result)]!;
  const flipClass = () => flipClassOf[flipOf(result)]!;
  const edgeClass = () => orderClassOf[edgeOrderOf(result)]!;
  const cornerClass = () => edgeToCornerSymmetry(orderClassOf[cornerOrderOf(result)]!);

  let orderClasses = 0;
  const groupOrders = (order: number) => {
    if (orderClassOf[order] !== 0) return;
    const first = withEdges([...unranked(order, 8), 8, 9, 10, 11]);
    for (let symmetry = 0; symmetry < 16; symmetry++) {
      conjugateEdges(first, symmetry, result);
      const seen = edgeOrderOf(result);
      if (seen === order) orderSymmetries[orderClasses]! |= 1 << symmetry;
      orderClassOf[seen] = (orderClasses << 4) | symmetry;
    }
    orders[orderClasses++] = order;
  };

  let flipClasses = 0;
  const groupFlips = (flip: number) => {
    if (flipClassOf[flip] !== 0) return;
    setFlip(cubies, flip);
    for (let symmetry = 0; symmetry < 8; symmetry++) {
      conjugateEdges(cubies, symmetry * 2, result);
      const seen = flipOf(result);
      if (seen === flip) flipSymmetries[flipClasses]! |= 1 << symmetry;
      flipOfClass[(flipClasses << 3) | symmetry] = seen;
      flipClassOf[seen] = (flipClasses << 3) | symmetry;
    }
    flips[flipClasses++] = flip;
  };

  let twistClasses = 0;
  const groupTwists = (twist: number) => {
    if (twistClassOf[twist] !== 0) return;
    setTwist(cubies, twist);
    for (let symmetry = 0; symmetry < 8; symmetry++) {
      conjugateCorners(cubies, symmetry * 2, result);
      const seen = twistOf(result);
      if (seen === twist) twistSymmetries[twistClasses]! |= 1 << symmetry;
      twistClassOf[seen] = (twistClasses << 3) | symmetry;
    }
    twists[twistClasses++] = twist;
  };

  const fillOrder = (row: number) => {
    const order = orders[row]!;
    const pieces = unranked(order, 8);
    const asEdges = withEdges([...pieces, 8, 9, 10, 11]);
    const asCorners = withCorners(pieces);
    combinationOfOrder[row] = combinationOf(asCorners.corners, 0, 0) + parityOfRank(order, 8) * 70;
    inverseOrder[row] = orderClassOf[edgeOrderOf(inverseCubies(asEdges))]!;
    for (let late = 0; late < LATE_TURN_COUNT; late++) {
      const turn = TURNS[LATE_TURNS[late]!]!;
      multiplyEdges(asEdges, turn, result);
      edgeAfter[row * LATE_TURN_COUNT + late] = edgeClass();
      multiplyCorners(asCorners, turn, result);
      cornerAfter[row * LATE_TURN_COUNT + late] = cornerClass();
    }
  };

  const fillMiddle = (middle: number) => {
    const order = unranked(middle, 4).map((piece) => piece + 8);
    const first = withEdges([0, 1, 2, 3, 4, 5, 6, 7, ...order]);
    inverseMiddle[middle] = middleOrderOf(inverseCubies(first));
    for (let late = 0; late < LATE_TURN_COUNT; late++) {
      multiplyEdges(first, TURNS[LATE_TURNS[late]!]!, result);
      middleAfter[middle * LATE_TURN_COUNT + late] = middleOrderOf(result);
    }
    for (let symmetry = 0; symmetry < 16; symmetry++) {
      conjugateEdges(first, SYMMETRY_QUOTIENT[symmetry]!, result);
      middleSeen[(middle << 4) | symmetry] = middleOrderOf(result);
    }
  };

  const fillCombination = (row: number) => {
    const odd = Math.floor(row / 70);
    const first = withCorners(ofCombination(row % 70, 8, 0));
    for (let late = 0; late < LATE_TURN_COUNT; late++) {
      multiplyCorners(first, TURNS[LATE_TURNS[late]!]!, result);
      const parity = ((ODD_LATE_TURNS >> late) & 1) ^ odd;
      combinationAfter[row * LATE_TURN_COUNT + late] =
        combinationOf(result.corners, 0, 0) + 70 * parity;
    }
    for (let symmetry = 0; symmetry < 16; symmetry++) {
      conjugateCorners(first, SYMMETRY_QUOTIENT[symmetry]!, result);
      combinationSeen[(row << 4) | symmetry] = combinationOf(result.corners, 0, 0) + 70 * odd;
    }
  };

  const fillFlip = (row: number) => {
    setFlip(cubies, flips[row]!);
    for (let turn = 0; turn < TURN_COUNT; turn++) {
      multiplyEdges(cubies, TURNS[turn]!, result);
      flipAfter[row * TURN_COUNT + turn] = flipClass();
    }
  };

  const fillTwist = (row: number) => {
    setTwist(cubies, twists[row]!);
    for (let turn = 0; turn < TURN_COUNT; turn++) {
      multiplyCorners(cubies, TURNS[turn]!, result);
      twistAfter[row * TURN_COUNT + turn] = twistClass();
    }
  };

  const fillSlice = (slice: number) => {
    const first = withEdges(ofCombination(SLICE_COUNT - 1 - slice, 12, 8));
    for (let turn = 0; turn < TURN_COUNT; turn++) {
      multiplyEdges(first, TURNS[turn]!, result);
      sliceAfter[slice * TURN_COUNT + turn] = sliceOf(result);
    }
    for (let symmetry = 0; symmetry < 8; symmetry++) {
      conjugateEdges(first, SYMMETRY_QUOTIENT[symmetry * 2]!, result);
      sliceSeen[(slice << 3) | symmetry] = sliceOf(result);
    }
  };

  const jobs: Job[] = [
    perRow(FLIP_COUNT, 16, groupFlips),
    perRow(TWIST_COUNT, 16, groupTwists),
    perRow(PERMUTATION_COUNT, 16, groupOrders),
    perRow(FLIP_CLASSES, 8, fillFlip),
    perRow(TWIST_CLASSES, 8, fillTwist),
    perRow(SLICE_COUNT, 8, fillSlice),
    perRow(PERMUTATION_CLASSES, 8, fillOrder),
    perRow(MIDDLE_COUNT, 8, fillMiddle),
    perRow(COMBINATION_COUNT, 8, fillCombination),
  ];

  return {
    jobs,
    flipClassOf,
    twistClassOf,
    orderClassOf,
    flipOfClass,
    flipSymmetries,
    twistSymmetries,
    orderSymmetries,
    inverseOrder,
    inverseMiddle,
    combinationOfOrder,
    flipAfter,
    twistAfter,
    sliceAfter,
    cornerAfter,
    edgeAfter,
    middleAfter,
    combinationAfter,
    sliceSeen,
    middleSeen,
    combinationSeen,
  };
}

/** The same cube seen a quarter of a turn around, which the second phase of looking uses. */
export function seenFromTheSide(cubies: Cubies): Cubies {
  const seen = solvedCubies();
  conjugateCorners(cubies, 1, seen);
  conjugateEdges(cubies, 1, seen);
  return seen;
}
