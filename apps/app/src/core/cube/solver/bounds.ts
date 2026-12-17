/**
 * The tables that say how many turns are left at least, by which the search gives
 * up early on ways that can't work. Each entry takes four bits.
 *
 * Ported from Shuang Chen's min2phase (MIT). Copyright (c) 2023 Chen Shuang.
 */

import {
  COMBINATION_COUNT,
  FLIP_CLASSES,
  FLIP_COUNT,
  LATE_TURN_COUNT,
  MIDDLE_COUNT,
  PERMUTATION_CLASSES,
  SLICE_COUNT,
  SYMMETRIC_TURN_OF_EIGHT,
  TURN_COUNT,
  TWIST_CLASSES,
  type Coordinates,
  type Job,
} from './coordinates';

const EVERY = 0x11111111;

/** The entry at `index`: eight to each number. */
export const readBound = (table: Int32Array, index: number) =>
  (table[index >> 3]! >> (index << 2)) & 15;

/** Changes an entry from one value to another, given what tells them apart. */
function changeBound(table: Int32Array, index: number, difference: number): void {
  table[index >> 3]! ^= difference << (index << 2);
}

/** Whether none of the eight entries is 0. */
const noneIsZero = (entries: number) => ((entries - EVERY) & ~entries & 0x88888888) === 0;

type Shape = {
  table: Int32Array;
  /** How many raw numbers each class of the other coordinate goes with. */
  rawCount: number;
  classCount: number;
  turnCount: number;
  /** The turn of this index and the two before are of one face: which of them to skip, two bits each. */
  skips: number;
  /** [class][turn], flat: the class after it and its symmetry. */
  classAfter: Uint16Array;
  /** How many bits the symmetry takes there. */
  symmetryBits: number;
  /** The symmetries that don't change each class. */
  classSymmetries: Uint16Array;
  /** The raw number after a turn, seen through a symmetry. */
  rawAfter: (raw: number, turn: number, symmetry: number) => number;
  /** A raw number seen through a symmetry that doesn't change its class. */
  rawSeen: (raw: number, symmetry: number) => number;
  /** Until this depth the search goes from what is known; past it, from what isn't. */
  forwardDepth: number;
  depth: number;
};

const sizeOf = (entries: number) => Math.ceil(entries / 8);

/**
 * The jobs that fill a table, one depth after the other. Before each depth what isn't
 * known yet counts as one turn more than the last depth, so the table is right (though
 * it knows less) at any depth.
 */
function jobsOf(shape: Shape): Job[] {
  const { table, rawCount, classCount, turnCount, skips, classAfter } = shape;
  const { symmetryBits, classSymmetries, rawAfter, rawSeen } = shape;
  const size = rawCount * classCount;
  const symmetryMask = (1 << symmetryBits) - 1;
  const jobs: Job[] = [];
  jobs.push({
    count: 1,
    grain: 1,
    run: () => {
      table.fill(EVERY);
      changeBound(table, 0, 1);
    },
  });
  for (let depth = 0; depth < shape.depth; depth++) {
    const unknown = ~((depth + 1) * EVERY);
    jobs.push({
      count: table.length,
      grain: 2048,
      run: (from, to) => {
        for (let word = from; word < to; word++) {
          let entries = table[word]! ^ unknown;
          entries &= entries >> 1;
          table[word]! += entries & (entries >> 2) & EVERY;
        }
      },
    });
    const backward = depth > shape.forwardDepth;
    const wanted = backward ? depth + 2 : depth;
    const wantedEverywhere = wanted * EVERY;
    const sought = backward ? depth : depth + 2;
    const difference = (depth + 1) ^ (depth + 2);
    const entry = (index: number) => {
      const raw = index % rawCount;
      const row = (index / rawCount) | 0;
      for (let turn = 0; turn < turnCount; turn++) {
        const after = classAfter[row * turnCount + turn]!;
        const nextRaw = rawAfter(raw, turn, after & symmetryMask);
        const nextRow = (after >> symmetryBits) * rawCount;
        const next = nextRow + nextRaw;
        const bound = readBound(table, next);
        if (bound !== sought) {
          if (bound < depth) turn += (skips >> turn) & 3;
          continue;
        }
        if (backward) {
          changeBound(table, index, difference);
          return;
        }
        changeBound(table, next, difference);
        let same = classSymmetries[after >> symmetryBits]! >> 1;
        for (let symmetry = 1; same !== 0; symmetry++, same >>= 1) {
          if ((same & 1) === 0) continue;
          const twin = nextRow + rawSeen(nextRaw, symmetry);
          if (readBound(table, twin) === sought) changeBound(table, twin, difference);
        }
      }
    };
    jobs.push({
      count: table.length,
      grain: 32,
      run: (from, to) => {
        for (let word = from; word < to; word++) {
          const entries = table[word]!;
          if (noneIsZero(entries ^ wantedEverywhere)) continue;
          const last = Math.min((word << 3) + 8, size);
          for (let index = word << 3, rest = entries; index < last; index++, rest >>= 4)
            if ((rest & 15) === wanted) entry(index);
        }
      },
    });
  }
  return jobs;
}

export type Bounds = ReturnType<typeof createBounds>;

/** The bounds, empty, and the jobs that fill them once the coordinates are. */
export function createBounds(coordinates: Coordinates) {
  // Read from here in the loops below: a bundler reads an import from its module every time.
  const turnCount = TURN_COUNT;
  const lateTurnCount = LATE_TURN_COUNT;
  const symmetricTurn = SYMMETRIC_TURN_OF_EIGHT;
  const { flipClassOf, flipOfClass, flipAfter, twistAfter, sliceAfter, sliceSeen } = coordinates;
  const { middleAfter, middleSeen, combinationAfter, combinationSeen } = coordinates;
  const { flipSymmetries, twistSymmetries, orderSymmetries, cornerAfter, edgeAfter } = coordinates;

  const sliceTwist = new Int32Array(sizeOf(SLICE_COUNT * TWIST_CLASSES));
  const sliceFlip = new Int32Array(sizeOf(SLICE_COUNT * FLIP_CLASSES));
  const flipTwist = new Int32Array(sizeOf(FLIP_COUNT * TWIST_CLASSES));
  const middleCorners = new Int32Array(sizeOf(MIDDLE_COUNT * PERMUTATION_CLASSES));
  const combinationEdges = new Int32Array(sizeOf(COMBINATION_COUNT * PERMUTATION_CLASSES));

  const early = { turnCount: TURN_COUNT, skips: 0x92492, symmetryBits: 3, forwardDepth: 6 };
  const late = { turnCount: LATE_TURN_COUNT, skips: 0x42, symmetryBits: 4 };
  const slice = {
    ...early,
    rawCount: SLICE_COUNT,
    rawAfter: (raw: number, turn: number, symmetry: number) =>
      sliceSeen[(sliceAfter[raw * turnCount + turn]! << 3) | symmetry]!,
    rawSeen: (raw: number, symmetry: number) => sliceSeen[(raw << 3) | symmetry]!,
  };

  const jobs = [
    ...jobsOf({
      ...late,
      table: middleCorners,
      rawCount: MIDDLE_COUNT,
      classCount: PERMUTATION_CLASSES,
      classAfter: cornerAfter,
      classSymmetries: orderSymmetries,
      rawAfter: (raw, turn, symmetry) =>
        middleSeen[(middleAfter[raw * lateTurnCount + turn]! << 4) | symmetry]!,
      rawSeen: (raw, symmetry) =>
        middleSeen[(raw << 4) | (symmetry ^ ((0x00dddd00 >> (symmetry << 1)) & 3))]!,
      forwardDepth: 10,
      depth: 14,
    }),
    ...jobsOf({
      ...late,
      table: combinationEdges,
      rawCount: COMBINATION_COUNT,
      classCount: PERMUTATION_CLASSES,
      classAfter: edgeAfter,
      classSymmetries: orderSymmetries,
      rawAfter: (raw, turn, symmetry) =>
        combinationSeen[(combinationAfter[raw * lateTurnCount + turn]! << 4) | symmetry]!,
      rawSeen: (raw, symmetry) => combinationSeen[(raw << 4) | symmetry]!,
      forwardDepth: 8,
      depth: 13,
    }),
    ...jobsOf({
      ...slice,
      table: sliceTwist,
      classCount: TWIST_CLASSES,
      classAfter: twistAfter,
      classSymmetries: twistSymmetries,
      depth: 9,
    }),
    ...jobsOf({
      ...slice,
      table: sliceFlip,
      classCount: FLIP_CLASSES,
      classAfter: flipAfter,
      classSymmetries: flipSymmetries,
      depth: 9,
    }),
    ...jobsOf({
      ...early,
      table: flipTwist,
      rawCount: FLIP_COUNT,
      classCount: TWIST_CLASSES,
      classAfter: twistAfter,
      classSymmetries: twistSymmetries,
      rawAfter: (raw, turn, symmetry) => {
        const known = flipClassOf[raw]!;
        const seen = symmetricTurn[(turn << 3) | (known & 7)]!;
        const after = flipAfter[(known >> 3) * turnCount + seen]!;
        return flipOfClass[after ^ (known & 7) ^ symmetry]!;
      },
      rawSeen: (raw, symmetry) => flipOfClass[flipClassOf[raw]! ^ symmetry]!,
      depth: 9,
    }),
  ];

  return { jobs, sliceTwist, sliceFlip, flipTwist, middleCorners, combinationEdges };
}
