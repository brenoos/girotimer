/**
 * The search for a solution, in two phases: the first one takes the cube to where
 * U, D and half turns are enough, the second one from there to solved. All six ways
 * of looking at the cube are tried together (three axes, forwards and backwards),
 * shortest first phase first, also with turns made before it ("early turns"): the
 * first solution that is short enough is taken. It can stop anywhere and go on later.
 *
 * Ported from Shuang Chen's min2phase (MIT). Copyright (c) 2023 Chen Shuang.
 * Left out: shorter solutions after the first, optimal ones, and skipping what
 * the cube's own symmetry repeats.
 */

import { FACES, moveOf, type Move } from '../state';
import { readBound, type Bounds } from './bounds';
import {
  cornerOrderOf,
  edgeOrderOf,
  edgeToCornerSymmetry,
  flipOf,
  LATE_INDEX,
  LATE_TURNS,
  LATE_TURN_COUNT,
  middleOrderOf,
  seenAround,
  seenFromTheSide,
  SEEN_TURNS,
  sliceOf,
  SLICE_COUNT,
  SYMMETRIC_LATE_TURN,
  SYMMETRIC_TURN,
  SYMMETRIC_TURN_OF_EIGHT,
  SYMMETRY_PRODUCT,
  SYMMETRY_QUOTIENT,
  TURN_COUNT,
  twistOf,
  COMBINATION_COUNT,
  MIDDLE_COUNT,
  type Coordinates,
} from './coordinates';
import {
  inverseCubies,
  multiplyCorners,
  multiplyEdges,
  solvedCubies,
  TURNS,
  type Cubies,
} from './cubies';

/** The most turns the second phase may take: more would take too long to look for. */
const LATE_LENGTH = 12;
/** With early turns, the first phase isn't shorter than this. */
const FIRST_LENGTH = 7;
const MOST_EARLY_TURNS = 20;
/** The quarter turns of R, F, L and B: only they may end the early turns. */
const ENDS_EARLY_TURNS = 0b001_001_000_001_001_000;
/** [late turn, or 10 for none]: the late turns that make no sense after it, a bit for each. */
const USELESS_AFTER = [...LATE_TURNS.slice(0, LATE_TURN_COUNT), -1].map((previous) =>
  LATE_TURNS.slice(0, LATE_TURN_COUNT).reduce((useless, turn, index) => {
    const face = Math.floor(turn / 3);
    const previousFace = Math.floor(previous / 3);
    const sameAxis = face % 3 === previousFace % 3;
    return previous >= 0 && sameAxis && previousFace >= face ? useless | (1 << index) : useless;
  }, 0),
);

const NODES_PER_CLOCK = 32;
/**
 * A second phase this long is given up, so that a step is never much longer than it was
 * given. Few get this far, and a few of those would take seconds: another way comes sooner.
 */
const LATE_NODES = 1000;

const FOUND = 0;
const NEXT_POWER = 1;
const NEXT_FACE = 2;

export type Search = {
  /** Goes on for about this long (a little more on a slow device). True when it's over. */
  step: (budgetMs: number) => boolean;
  /** The solution, once it's over; null if there is none short enough. */
  solution: () => Move[] | null;
};

export type SearchOptions = {
  /** The most turns the solution may have. */
  longest?: number;
  /** How many cubes to look at before giving up, a second phase counting as eight. */
  patience?: number;
  /**
   * Solutions this refuses are passed over. Without it, the one found is shortened if
   * that's easy, so that a cube a turn or two away isn't solved in ten.
   */
  accepts?: (solution: readonly Move[]) => boolean;
};

export function now(): number {
  return performance.now();
}

/** Puts together turns of one face, also with one of the opposite face between them. */
function simplified(turns: readonly number[]): number[] {
  const result: number[] = [];
  for (const turn of turns) {
    const face = Math.floor(turn / 3);
    const faceAt = (index: number) => Math.floor((result[index] ?? -1) / 3);
    const last = result.length - 1;
    const across = last > 0 && faceAt(last) % 3 === face % 3 && faceAt(last - 1) === face;
    const index = faceAt(last) === face ? last : across ? last - 1 : -1;
    if (index < 0) {
      result.push(turn);
      continue;
    }
    const quarters = ((result[index]! % 3) + (turn % 3) + 2) % 4;
    if (quarters === 0) result.splice(index, 1);
    else result[index] = face * 3 + quarters - 1;
  }
  return result;
}

const asMove = (turn: number): Move => moveOf(FACES[Math.floor(turn / 3)]!, (turn % 3) + 1)!;
/** The same face the other way: a half turn stays. */
const undone = (turn: number) => turn - (turn % 3) + 2 - (turn % 3);

export function createSearch(
  coordinates: Coordinates,
  bounds: Bounds,
  cubies: Cubies,
  { longest, patience = Infinity, accepts }: SearchOptions & { longest: number },
): Search {
  const { flipClassOf, twistClassOf, orderClassOf, flipOfClass, inverseOrder } = coordinates;
  const { inverseMiddle, combinationOfOrder, flipAfter, twistAfter, sliceAfter } = coordinates;
  const { cornerAfter, edgeAfter, middleAfter, sliceSeen, middleSeen } = coordinates;
  const { combinationSeen } = coordinates;
  const { sliceTwist, sliceFlip, flipTwist, middleCorners, combinationEdges } = bounds;

  // Read from here in the loops below: a bundler reads an import from its module every time.
  const bound = readBound;
  const sliceCount = SLICE_COUNT;
  const turnCount = TURN_COUNT;
  const lateTurnCount = LATE_TURN_COUNT;
  const combinationCount = COMBINATION_COUNT;
  const middleCount = MIDDLE_COUNT;
  const symmetricLateTurn = SYMMETRIC_LATE_TURN;
  const symmetricTurnOfEight = SYMMETRIC_TURN_OF_EIGHT;
  const symmetricTurn = SYMMETRIC_TURN;
  const symmetryProduct = SYMMETRY_PRODUCT;
  const symmetryQuotient = SYMMETRY_QUOTIENT;
  const toCorner = edgeToCornerSymmetry;
  const lateIndex = LATE_INDEX;
  const lateTurns = LATE_TURNS;

  // The cube from each of the six directions: three axes, and the same of its inverse.
  const inverse = inverseCubies(cubies);
  const around = (cube: Cubies) => [cube, seenAround(cube), seenAround(seenAround(cube))];
  const directions = [...around(cubies), ...around(inverse)];

  // Where the search is. The turns made are the path by which it goes on after a stop.
  let direction = 0;
  let length = 0;
  let firstLength = 0;
  let lateLength = 0;
  let lateNodesLeft = 0;
  let earlyCount = 0;
  let allowShorter = false;
  let patienceLeft = patience;
  let resuming = false;
  let stopped = false;
  /** Where the first phase stopped, in turns left. */
  let stoppedAt = 0;
  /** The clock isn't read at every node: that would be slow, and no step would get anywhere. */
  let untilClock = NODES_PER_CLOCK;
  let deadline = 0;
  let solution: Move[] | null = null;
  let over = false;
  const path = new Int32Array(longest + LATE_LENGTH + 2);
  const earlyTurns = new Int32Array(MOST_EARLY_TURNS);
  const earlyCubes = Array.from({ length: MOST_EARLY_TURNS + 1 }, solvedCubies);
  const cubesOnPath = Array.from({ length: longest + 2 }, solvedCubies);
  let validCubes = 0;

  // The first phase's numbers at each depth, by how many turns are left there.
  const twists = new Int32Array(longest + 2);
  const twistSymmetries = new Int32Array(longest + 2);
  const flips = new Int32Array(longest + 2);
  const flipSymmetries = new Int32Array(longest + 2);
  const slices = new Int32Array(longest + 2);
  const sideTwists = new Int32Array(longest + 2);
  const sideFlips = new Int32Array(longest + 2);
  const leastLeft = new Int32Array(longest + 2);

  /** Fills the numbers of a cube at a depth; false if it can't be done in the turns left. */
  function start(cube: Cubies, depth: number, left: number): boolean {
    const twist = twistClassOf[twistOf(cube)]!;
    const flip = flipClassOf[flipOf(cube)]!;
    const twistClass = twist >> 3;
    const twistSymmetry = twist & 7;
    let least = bound(flipTwist, (twistClass << 11) | flipOfClass[flip ^ twistSymmetry]!);
    if (least > left) return false;
    const slice = sliceOf(cube);
    const sliceByTwist = sliceSeen[(slice << 3) | twistSymmetry]!;
    const sliceByFlip = sliceSeen[(slice << 3) | (flip & 7)]!;
    least = Math.max(
      least,
      bound(sliceTwist, twistClass * sliceCount + sliceByTwist),
      bound(sliceFlip, (flip >> 3) * sliceCount + sliceByFlip),
    );
    if (least > left) return false;
    const side = seenFromTheSide(cube);
    const sideTwist = twistClassOf[twistOf(side)]!;
    const sideFlip = flipClassOf[flipOf(side)]!;
    const sideRaw = flipOfClass[sideFlip ^ (sideTwist & 7)]!;
    least = Math.max(least, bound(flipTwist, ((sideTwist >> 3) << 11) | sideRaw));
    if (least > left) return false;
    twists[depth] = twistClass;
    twistSymmetries[depth] = twistSymmetry;
    flips[depth] = flip >> 3;
    flipSymmetries[depth] = flip & 7;
    slices[depth] = slice;
    sideTwists[depth] = sideTwist;
    sideFlips[depth] = sideFlip;
    leastLeft[depth] = least;
    return true;
  }

  /** The inverse of a permutation, by its class and symmetry. */
  function inverseOfEdges(order: number): number {
    const known = inverseOrder[order >> 4]!;
    return (known & 0xfff0) | symmetryProduct[((known & 15) << 4) | (order & 15)]!;
  }
  function inverseOfCorners(order: number): number {
    const known = toCorner(inverseOrder[order >> 4]!);
    return (known & 0xfff0) | symmetryProduct[((known & 15) << 4) | (order & 15)]!;
  }

  /** At least how many turns solve these edges along with which corners are up. */
  function boundOf(edges: number, corners: number): number {
    const relative = symmetryQuotient[((edges & 15) << 4) | (corners & 15)]!;
    const combination = combinationOfOrder[corners >> 4]!;
    return bound(
      combinationEdges,
      (edges >> 4) * combinationCount + combinationSeen[(combination << 4) | relative]!,
    );
  }

  function boundOfMiddle(corners: number, middle: number): number {
    return bound(
      middleCorners,
      (corners >> 4) * middleCount + middleSeen[(middle << 4) | (corners & 15)]!,
    );
  }

  const cornersAfter = (corners: number, late: number) => {
    const turn = symmetricLateTurn[(late << 4) | (corners & 15)]!;
    const after = cornerAfter[(corners >> 4) * lateTurnCount + turn]!;
    return (after & 0xfff0) | symmetryProduct[((after & 15) << 4) | (corners & 15)]!;
  };
  const edgesAfter = (edges: number, late: number) => {
    const turn = symmetricLateTurn[(late << 4) | (edges & 15)]!;
    const after = edgeAfter[(edges >> 4) * lateTurnCount + turn]!;
    return (after & 0xfff0) | symmetryProduct[((after & 15) << 4) | (edges & 15)]!;
  };

  /**
   * The second phase. Orders are `class << 4 | symmetry`. Gives how many of the turns
   * it had left over (0 or more) when it solved the cube; below 0 it didn't, and the
   * lower, the farther it was.
   */
  function late(
    edges: number,
    corners: number,
    middle: number,
    left: number,
    depth: number,
    previous: number,
  ): number {
    if (edges >> 4 === 0 && corners >> 4 === 0 && middle === 0) return left;
    if (--lateNodesLeft < 0) return -1;
    const useless = USELESS_AFTER[previous]!;
    for (let turn = 0; turn < lateTurnCount; turn++) {
      if ((useless >> turn) & 1) {
        turn += (0x42 >> turn) & 3;
        continue;
      }
      const nextCorners = cornersAfter(corners, turn);
      const nextEdges = edgesAfter(edges, turn);
      let least = boundOf(inverseOfEdges(nextEdges), inverseOfCorners(nextCorners));
      if (least > left + 1) return left - least + 1;
      if (least >= left) {
        turn += (0x42 >> turn) & 3 & (left - least);
        continue;
      }
      const nextMiddle = middleAfter[middle * lateTurnCount + turn]!;
      least = boundOfMiddle(nextCorners, nextMiddle);
      if (least < left) least = Math.max(least, boundOf(nextEdges, nextCorners));
      if (least >= left) {
        turn += (0x42 >> turn) & 3 & (left - least);
        continue;
      }
      const result = late(nextEdges, nextCorners, nextMiddle, left - 1, depth + 1, turn);
      if (result >= 0) {
        path[depth] = lateTurns[turn]!;
        return result;
      }
      if (result < -2) break;
      if (result < -1) turn += (0x42 >> turn) & 3;
    }
    return -1;
  }

  /** Writes down the solution found, as it is made on the cube held as usual, if it's accepted. */
  function keep(count: number): boolean {
    const turns = [...path.subarray(0, count)];
    for (let index = earlyCount - 1; index >= 0; index--) turns.push(earlyTurns[index]!);
    const seen = SEEN_TURNS[direction % 3]!;
    const made = simplified(turns).map((turn) => seen[turn]!);
    const moves = (direction < 3 ? made : made.reverse().map(undone)).map(asMove);
    if (accepts && !accepts(moves)) return false;
    solution = moves;
    return true;
  }

  /** Looks for a second phase; how far the bounds say it is beyond what's allowed, or 0 if found. */
  function tryLate(edges: number, corners: number, middle: number): number {
    const least = Math.max(
      boundOf(inverseOfEdges(edges), inverseOfCorners(corners)),
      boundOf(edges, corners),
      boundOfMiddle(corners, middle),
    );
    if (least > lateLength) return least - lateLength;
    let result = NEXT_POWER;
    for (let left = lateLength; left >= least; left--) {
      lateNodesLeft = LATE_NODES;
      const rest = late(edges, corners, middle, left, firstLength, lateTurnCount);
      if (rest < 0) break;
      left -= rest;
      if (!keep(firstLength + left)) break;
      result = FOUND;
      if (accepts) break;
    }
    return result;
  }

  /**
   * At the end of a first phase, the second one. The last turn of the first phase, if it
   * was made the other way, also ends it, and the same goes for the last early turn: they
   * are tried too, so that neither is searched for.
   */
  function switchPhase(): number {
    for (let index = validCubes; index < firstLength; index++) {
      const turn = TURNS[path[index]!]!;
      multiplyCorners(cubesOnPath[index]!, turn, cubesOnPath[index + 1]!);
      multiplyEdges(cubesOnPath[index]!, turn, cubesOnPath[index + 1]!);
    }
    validCubes = firstLength;
    const cube = cubesOnPath[firstLength]!;
    let corners = toCorner(orderClassOf[cornerOrderOf(cube)]!);
    let edges = orderClassOf[edgeOrderOf(cube)]!;
    let middle = middleOrderOf(cube);
    const lastTurn = firstLength === 0 ? -1 : path[firstLength - 1]!;
    const lastEarly = earlyCount === 0 ? -1 : earlyTurns[earlyCount - 1]!;

    let result = NEXT_POWER;
    const ways = (earlyCount === 0 ? 1 : 2) * (firstLength === 0 ? 1 : 2);
    let waysLeft = (1 << ways) - 1;
    // As it is, with the last turn back, with the early one too, with only the early one.
    for (let way = 0; way < ways; way++) {
      if ((waysLeft >> way) & 1) {
        waysLeft &= ~(1 << way);
        result = tryLate(edges, corners, middle);
        if (result === FOUND || result > 2) break;
        if (result === 2) waysLeft &= 4 << way;
      }
      if (waysLeft === 0) break;
      if ((way & 1) === 0 && firstLength > 0) {
        const half = Math.floor(lastTurn / 3) * 3 + 1;
        path[firstLength - 1] = half * 2 - path[firstLength - 1]!;
        const turn = lateIndex[half]!;
        middle = middleAfter[middle * lateTurnCount + turn]!;
        corners = cornersAfter(corners, turn);
        edges = edgesAfter(edges, turn);
      } else if (earlyCount > 0) {
        const half = Math.floor(lastEarly / 3) * 3 + 1;
        earlyTurns[earlyCount - 1] = half * 2 - earlyTurns[earlyCount - 1]!;
        const turn = lateIndex[half]!;
        const turnedMiddle = middleAfter[inverseMiddle[middle]! * lateTurnCount + turn]!;
        middle = inverseMiddle[turnedMiddle]!;
        corners = inverseOfCorners(cornersAfter(inverseOfCorners(corners), turn));
        edges = inverseOfEdges(edgesAfter(inverseOfEdges(edges), turn));
      }
    }
    // The last turn of the path is written again by whoever goes on from it.
    if (earlyCount > 0) earlyTurns[earlyCount - 1] = lastEarly;
    return result === FOUND ? FOUND : NEXT_FACE;
  }

  /** Whether to stop before a node of this weight (the second phases' are greater). */
  function stopsAt(left: number, weight: number): boolean {
    patienceLeft -= weight;
    if (patienceLeft < 0) return true;
    untilClock -= weight;
    if (untilClock > 0) return false;
    untilClock = NODES_PER_CLOCK;
    if (now() < deadline) return false;
    stopped = true;
    stoppedAt = left;
    return true;
  }

  /** The first phase, from the numbers at `depth`, with `left` turns to go. */
  function first(depth: number, left: number, previousFace: number): number {
    const ends = leastLeft[depth] === 0 && left < 5;
    if (resuming && left === stoppedAt) resuming = false;
    else if (!resuming && stopsAt(left, ends ? 8 : 1)) return FOUND;
    if (ends) {
      if (!allowShorter && left > 0) return NEXT_POWER;
      firstLength -= left;
      const result = switchPhase();
      firstLength += left;
      return result;
    }
    const twist = twists[depth]!;
    const twistSymmetry = twistSymmetries[depth]!;
    const flip = flips[depth]!;
    const flipSymmetry = flipSymmetries[depth]!;
    const slice = slices[depth]!;
    const sideTwist = sideTwists[depth]!;
    const sideFlip = sideFlips[depth]!;
    for (let face = 0; face < turnCount; face += 3) {
      if (face === previousFace || face === previousFace - 9) continue;
      for (let turn = face; turn < face + 3; turn++) {
        if (resuming && turn !== path[firstLength - left]) continue;

        const flipTurn = symmetricTurnOfEight[(turn << 3) | flipSymmetry]!;
        const nextFlip = flipAfter[flip * turnCount + flipTurn]! ^ flipSymmetry;
        const twistTurn = symmetricTurnOfEight[(turn << 3) | twistSymmetry]!;
        const nextTwist = twistAfter[twist * turnCount + twistTurn]! ^ twistSymmetry;
        const relative = flipOfClass[nextFlip ^ (nextTwist & 7)]!;
        let least = bound(flipTwist, ((nextTwist >> 3) << 11) | relative);
        if (least > left) break;

        const nextSlice = sliceAfter[slice * turnCount + turn]!;
        const sliceByTwist = sliceSeen[(nextSlice << 3) | (nextTwist & 7)]!;
        const boundByTwist = bound(sliceTwist, (nextTwist >> 3) * sliceCount + sliceByTwist);
        if (boundByTwist > left) break;
        if (boundByTwist > least) least = boundByTwist;
        const sliceByFlip = sliceSeen[(nextSlice << 3) | (nextFlip & 7)]!;
        const boundByFlip = bound(sliceFlip, (nextFlip >> 3) * sliceCount + sliceByFlip);
        if (boundByFlip > left) break;
        if (boundByFlip > least) least = boundByFlip;
        if (least === left) continue;

        const sideTurn = symmetricTurn[3 * turnCount + turn]!;
        const sideFlipTurn = symmetricTurnOfEight[(sideTurn << 3) | (sideFlip & 7)]!;
        const nextSideFlip =
          flipAfter[(sideFlip >> 3) * turnCount + sideFlipTurn]! ^ (sideFlip & 7);
        const sideTwistTurn = symmetricTurnOfEight[(sideTurn << 3) | (sideTwist & 7)]!;
        const nextSideTwist =
          twistAfter[(sideTwist >> 3) * turnCount + sideTwistTurn]! ^ (sideTwist & 7);
        const sideRelative = flipOfClass[nextSideFlip ^ (nextSideTwist & 7)]!;
        const boundBySide = bound(flipTwist, ((nextSideTwist >> 3) << 11) | sideRelative);
        if (boundBySide > left) break;
        if (boundBySide === left) continue;

        twists[left] = nextTwist >> 3;
        twistSymmetries[left] = nextTwist & 7;
        flips[left] = nextFlip >> 3;
        flipSymmetries[left] = nextFlip & 7;
        slices[left] = nextSlice;
        sideTwists[left] = nextSideTwist;
        sideFlips[left] = nextSideFlip;
        leastLeft[left] = least;
        path[firstLength - left] = turn;
        if (validCubes > firstLength - left) validCubes = firstLength - left;
        const result = first(left, left - 1, face);
        if (result === FOUND) return FOUND;
        if (result >= NEXT_FACE) break;
      }
    }
    return NEXT_POWER;
  }

  /** The first phase after each way of making up to `left` more early turns. */
  function early(left: number, previous: number, cube: Cubies): number {
    earlyCount = MOST_EARLY_TURNS - left;
    const mayEnd = earlyCount === 0 || (ENDS_EARLY_TURNS >> previous) & 1;
    if (resuming ? firstLength === length - earlyCount : mayEnd) {
      firstLength = length - earlyCount;
      if (!resuming && stopsAt(firstLength, 4)) return FOUND;
      cubesOnPath[0] = cube;
      validCubes = 0;
      allowShorter = firstLength === FIRST_LENGTH && earlyCount !== 0;
      if (start(cube, firstLength + 1, firstLength)) {
        if (first(firstLength + 1, firstLength, -1) === FOUND) return FOUND;
      } else resuming = false;
    }
    const made = MOST_EARLY_TURNS - left;
    if (left === 0 || made + FIRST_LENGTH >= length) return NEXT_POWER;
    const last = left === 1 || made + 1 + FIRST_LENGTH >= length;
    const previousFace = previous < 0 ? -1 : Math.floor(previous / 3);
    for (let turn = 0; turn < turnCount; turn++) {
      const face = Math.floor(turn / 3);
      if (previousFace >= 0 && face % 3 === previousFace % 3) continue;
      if (resuming && turn !== earlyTurns[made]) continue;
      if (last && ((ENDS_EARLY_TURNS >> turn) & 1) === 0) continue;
      multiplyCorners(TURNS[turn]!, cube, earlyCubes[left]!);
      multiplyEdges(TURNS[turn]!, cube, earlyCubes[left]!);
      earlyTurns[made] = turn;
      if (early(left - 1, turn, earlyCubes[left]!) === FOUND) return FOUND;
    }
    return NEXT_POWER;
  }

  /** Every length of the first phase, from every direction. */
  function run(): void {
    for (; length <= longest; length++) {
      lateLength = Math.min(LATE_LENGTH, longest - length);
      for (; direction < 6; direction++)
        if (early(MOST_EARLY_TURNS, -1, directions[direction]!) === FOUND) return;
      direction = 0;
    }
  }

  return {
    step(budgetMs) {
      if (over) return true;
      deadline = now() + budgetMs;
      resuming = stopped;
      stopped = false;
      untilClock = NODES_PER_CLOCK;
      run();
      over = !stopped;
      return over;
    },
    solution: () => solution && [...solution],
  };
}
