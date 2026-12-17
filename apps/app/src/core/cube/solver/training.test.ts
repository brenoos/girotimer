import { describe, expect, it } from 'vitest';

import {
  applied,
  FACES,
  faceOf,
  inverted,
  merged,
  moveOf,
  OPPOSITE,
  parseMoves,
  SOLVED,
  type Face,
  type Facelets,
  type Move,
} from '../state';
import { crossLength, prepareCross } from './cross';
import { cubiesOf, faceletsOf, solvedCubies } from './cubies';
import {
  AROUND,
  EVERY_ROTATION,
  inverseRotation,
  rotatedFacelets,
  rotatedMoves,
  TO_BOTTOM,
} from './rotation';
import { createSolver } from './solver';
import { counted, inPlace, piecesWith, seeded, surprise } from './testing';
import {
  containsRun,
  crossScramble,
  cubesOf,
  f2lScramble,
  orientationScramble,
  pairScramble,
  permutationScramble,
  runsToAvoid,
  startTraining,
  type CrossLength,
  type Scramble,
  type Training,
} from './training';

const moves = (text: string): Move[] => parseMoves(text)!;
const solver = createSolver();
solver.prepare(Infinity);
prepareCross(Infinity);
const random = seeded(5);

const PAIRS = [
  "R U R'",
  "R U' R'",
  "F' U' F",
  "U R U' R'",
  "R U2 R' U R U' R'",
  "R U' R' U R U2 R' U R U' R'",
  "R U R' U' R U R' U' R U R'",
].map(moves);
const ORIENTATIONS = {
  sune: moves("R U R' U R U2 R'"),
  antisune: moves("R U2 R' U' R U' R'"),
  // OLL 33 and 45, and 21, which is the same from two sides.
  shoelaces: moves("R U R' U' R' F R F'"),
  suit: moves("F R U R' U' F'"),
  cross: moves("R U R' U R U' R' U R U2 R'"),
  dot: moves("R U2 R2 F R F' U2 R' F R F'"),
};
const PERMUTATIONS = {
  tee: moves("R U R' U' R' F R2 U' R' U' R U R' F'"),
  aa: moves("R' F R' B2 R F' R' B2 R2"),
  ua: moves("R U' R U R U R U' R' U' R2"),
  aitch: moves('R2 L2 D R2 L2 U2 R2 L2 D R2 L2'),
  jay: moves("R U R' F' R U R' U' R' F R2 U' R'"),
};

// What is solved, read from the stickers alone.

const all = (facelets: Facelets, pieces: readonly (readonly number[])[]) =>
  pieces.every((stickers) => inPlace(facelets, stickers));
const crossEdges = (face: Face) => piecesWith(2, (faces) => faces.includes(face));
const isCrossDone = (facelets: Facelets, face: Face) => all(facelets, crossEdges(face));
/** The slots of a cross, each with its corner's and its edge's stickers. */
const slotsOf = (face: Face) =>
  piecesWith(3, (faces) => faces.includes(face)).map((corner) => {
    const sides = corner.map((sticker) => SOLVED[sticker]!).filter((letter) => letter !== face);
    const [edge] = piecesWith(2, (faces) => sides.every((side) => faces.includes(side as Face)));
    return [...corner, ...edge!];
  });
const solvedSlots = (facelets: Facelets, face: Face) =>
  slotsOf(face).map((stickers) => inPlace(facelets, stickers));
const isFirstTwoDone = (facelets: Facelets, face: Face) =>
  isCrossDone(facelets, face) && solvedSlots(facelets, face).every(Boolean);
const isOriented = (facelets: Facelets, face: Face) => {
  const start = FACES.indexOf(OPPOSITE[face]) * 9;
  return [...facelets.slice(start, start + 9)].every((letter) => letter === OPPOSITE[face]);
};

/** A turn of the face opposite to the cross: none, a quarter, a half or three quarters. */
const adjusted = (cross: Face, quarters: number): Move[] => {
  const move = moveOf(OPPOSITE[cross], quarters);
  return move ? [move] : [];
};
/** The algorithm as it's made on the cube with the cross down, from one of its four sides. */
const madeFrom = (algorithm: readonly Move[], cross: Face, side: number) =>
  rotatedMoves(rotatedMoves(algorithm, AROUND[side]!), inverseRotation(TO_BOTTOM[cross]));

/** The sides and adjustments from which the algorithm reaches the goal. */
function ways(
  facelets: Facelets,
  algorithm: readonly Move[],
  cross: Face,
  isGoal: (after: Facelets) => boolean,
): { side: number; quarters: number; solution: Move[] }[] {
  return [0, 1, 2, 3].flatMap((side) =>
    [0, 1, 2, 3].flatMap((quarters) => {
      const solution = [...adjusted(cross, quarters), ...madeFrom(algorithm, cross, side)];
      return isGoal(applied(facelets, solution)) ? [{ side, quarters, solution }] : [];
    }),
  );
}

function expectScramble({ scramble, facelets }: Scramble, algorithm: Move[] | null = null): void {
  expect(applied(SOLVED, scramble)).toBe(facelets);
  expect(scramble.length).toBeGreaterThanOrEqual(14);
  expect(scramble.length).toBeLessThanOrEqual(22);
  expect(merged(scramble)).toEqual(scramble);
  scramble.forEach((move, index) => {
    if (index > 1 && faceOf(scramble[index - 1]!) === OPPOSITE[faceOf(move)])
      expect(faceOf(scramble[index - 2]!)).not.toBe(faceOf(move));
  });
  if (!algorithm) return;
  const text = ` ${scramble.join(' ')} `;
  for (const rotation of EVERY_ROTATION) {
    const made = rotatedMoves(algorithm, rotation);
    expect(text).not.toContain(` ${made.join(' ')} `);
    expect(text).not.toContain(` ${inverted(made).join(' ')} `);
  }
}

describe('scrambles to train the cross', () => {
  const RANGES: Record<CrossLength, [number, number]> = {
    any: [0, 8],
    upTo5: [0, 5],
    6: [6, 6],
    from7: [7, 8],
  };
  const LENGTHS: CrossLength[] = ['any', 'upTo5', 6, 'from7'];

  it.each(LENGTHS)('have a cross of the length asked for on the face asked for: %s', (length) => {
    const [fewest, most] = RANGES[length];
    for (let round = 0; round < 120; round++) {
      const cross = FACES[round % 6]!;
      const found = crossScramble(solver, random, { cross, length });
      expectScramble(found);
      expect(crossLength(found.facelets, cross)).toBeGreaterThanOrEqual(fewest);
      expect(crossLength(found.facelets, cross)).toBeLessThanOrEqual(most);
    }
  });

  it.each(LENGTHS)('count the shortest of the six for any color: %s', (length) => {
    const [fewest, most] = RANGES[length];
    for (let round = 0; round < 40; round++) {
      const found = crossScramble(solver, random, { cross: 'any', length });
      expectScramble(found);
      const shortest = Math.min(...FACES.map((face) => crossLength(found.facelets, face)));
      expect(shortest).toBeGreaterThanOrEqual(fewest);
      expect(shortest).toBeLessThanOrEqual(most);
    }
  });

  const KNOWN = [1, 15, 158, 1394, 9809, 46381, 97254, 34966, 102];
  const draws = (cross: Face | 'any', length: CrossLength, times: number) => {
    const draw = cubesOf({ step: 'cross', cross, length }, random);
    let tries = 0;
    const cubes: Facelets[] = [];
    while (cubes.length < times) {
      const facelets = draw();
      tries++;
      if (facelets) cubes.push(facelets);
    }
    return { cubes, tries };
  };

  it('come as often as the cubes there are of each length', () => {
    const { cubes, tries } = draws('F', 'any', 12_000);
    expect(tries).toBe(12_000);
    const lengths = cubes.map((facelets) => crossLength(facelets, 'F'));
    const counts = counted(9, 12_000, () => lengths.pop()!);
    expect(surprise(counts.slice(3, 8), KNOWN.slice(3, 8))).toBeLessThan(4);
    const short = draws('R', 'upTo5', 6000);
    expect(short.tries / 6000).toBeCloseTo(190_080 / 57_758, 0);
    const shortLengths = short.cubes.map((facelets) => crossLength(facelets, 'R'));
    const shortCounts = counted(6, 6000, () => shortLengths.pop()!);
    expect(surprise(shortCounts.slice(2), KNOWN.slice(2, 6))).toBeLessThan(4);
    const far = draws('B', 'from7', 3000);
    expect(far.tries / 3000).toBeCloseTo(190_080 / 35_068, 0);
  });

  it.each(['U', 'R', 'any'] as const)('are any cube at all: %s', (cross) => {
    const cubes = draws(cross, 'any', 15_000).cubes.map((facelets) => cubiesOf(facelets)!);
    expect(cubes.every((cube) => cube !== null)).toBe(true);
    const distribution = (bins: number, value: (cube: (typeof cubes)[number]) => number) => {
      let index = 0;
      return counted(bins, cubes.length, () => value(cubes[index++]!));
    };
    for (let place = 0; place < 8; place++)
      expect(surprise(distribution(24, ({ corners }) => corners[place]!))).toBeLessThan(4);
    for (let place = 0; place < 12; place++)
      expect(surprise(distribution(24, ({ edges }) => edges[place]!))).toBeLessThan(4);
    const flips = distribution(512, ({ edges }) =>
      edges.slice(0, 9).reduce((sum, edge) => (sum << 1) | (edge & 1), 0),
    );
    expect(surprise(flips)).toBeLessThan(4);
  });

  it('of any color are far seldom, and found anyway', () => {
    const { tries } = draws('any', 'from7', 20);
    expect(tries / 20).toBeGreaterThan(1500);
    expect(tries / 20).toBeLessThan(9000);
  });
});

describe('scrambles to train a pair', () => {
  it.each(FACES)('leave one pair, that the algorithm solves, with the cross on %s', (cross) => {
    for (const algorithm of PAIRS) {
      for (let round = 0; round < 12; round++) {
        const found = pairScramble(solver, random, algorithm, cross);
        expectScramble(found, algorithm);
        expect(isCrossDone(found.facelets, cross)).toBe(true);
        expect(solvedSlots(found.facelets, cross).filter(Boolean)).toHaveLength(3);
        const reached = ways(found.facelets, algorithm, cross, (after) =>
          isFirstTwoDone(after, cross),
        );
        expect(reached.length).toBeGreaterThan(0);
      }
    }
  });

  it('come in any slot and turned any way, as often', () => {
    const algorithm = moves("R U' R'");
    const draw = cubesOf({ step: 'pair', cross: 'U', algorithm }, random);
    const counts = counted(16, 1600, () => {
      const [way, other] = ways(draw()!, algorithm, 'U', (after) => isFirstTwoDone(after, 'U'));
      expect(other).toBeUndefined();
      return way!.side * 4 + way!.quarters;
    });
    expect(surprise(counts)).toBeLessThan(4);
  });

  it('leave the last layer to chance', () => {
    const algorithm = moves("R U' R'");
    const draw = cubesOf({ step: 'pair', cross: 'D', algorithm }, random);
    const numbers = new Map<string, number>();
    // Four corners and four edges, in four slots, four ways each: far too many to repeat.
    for (let round = 0; round < 3000; round++) numbers.set(draw()!, round);
    expect(numbers.size).toBeGreaterThan(2950);
    let solved = 0;
    const done = counted(72, 7200, () => {
      // With the slot at the front right and the pair solved: the corner left at UFR, how
      // it's turned, and how the edge at UF is.
      const facelets = draw()!;
      const [way] = ways(facelets, algorithm, 'D', (after) => isFirstTwoDone(after, 'D'));
      const after = cubiesOf(applied(facelets, way!.solution))!;
      if (after.corners.join() === solvedCubies().corners.join()) solved++;
      const corner = after.corners[0]!;
      const edge = after.edges[1]!;
      return ((corner & 7) * 3 + (corner >> 3)) * 6 + (edge >> 1) + (edge & 1 ? 2 : 0);
    });
    expect(solved).toBeLessThan(40);
    expect(done.every((count) => count > 20)).toBe(true);
  }, 30_000);

  it('are refused for algorithms that break something else', () => {
    for (const text of ["R U R' U' L", "R U R' U' L' U L", "L' U L"])
      expect(() => pairScramble(solver, random, moves(text))).toThrow(/algorithm/);
    // The pair and three edges out of place, and the pair and three corners.
    const edges = [...moves('L F'), ...PERMUTATIONS.ua, ...moves("F' L'"), ...PAIRS[0]!];
    expect(() => pairScramble(solver, random, edges)).toThrow(/algorithm/);
    const corners = [...moves('L F'), ...PERMUTATIONS.aa, ...moves("F' L'"), ...PAIRS[0]!];
    expect(() => pairScramble(solver, random, corners)).toThrow(/algorithm/);
    // A last layer algorithm leaves the pair as it was.
    expect(() => pairScramble(solver, random, ORIENTATIONS.sune)).toThrow(/algorithm/);
  });
});

describe('scrambles to train the first two layers', () => {
  it.each(FACES)('leave the cross and no pair, with the cross on %s', (cross) => {
    for (let round = 0; round < 40; round++) {
      const found = f2lScramble(solver, random, cross);
      expectScramble(found);
      expect(isCrossDone(found.facelets, cross)).toBe(true);
      expect(solvedSlots(found.facelets, cross).some(Boolean)).toBe(false);
    }
  });

  it('refuse only what has a pair', () => {
    const draw = cubesOf({ step: 'f2l', cross: 'D' }, random);
    const drawn = Array.from({ length: 20_000 }, draw);
    const cubes = drawn.flatMap((facelets) => (facelets ? [cubiesOf(facelets)!] : []));
    // A pair is there one time in 384 for each slot: about 1% of the times some is.
    expect(20_000 - cubes.length).toBeGreaterThan(150);
    expect(20_000 - cubes.length).toBeLessThan(270);
    for (const place of [0, 1, 2, 3]) {
      let index = 0;
      const corners = counted(24, cubes.length, () => cubes[index++]!.corners[place]!);
      expect(surprise(corners)).toBeLessThan(4);
      index = 0;
      const edges = counted(24, cubes.length, () => cubes[index++]!.edges[place]!);
      expect(surprise(edges.filter((_, edge) => edge < 8 || edge >= 16))).toBeLessThan(4);
    }
    // Pieces in their slot without the other are allowed.
    expect(cubes.some(({ corners, edges }) => corners[4] === 4 && edges[8] !== 16)).toBe(true);
    expect(cubes.some(({ corners, edges }) => corners[4] !== 4 && edges[8] === 16)).toBe(true);
  }, 30_000);
});

describe('scrambles to train the orientation', () => {
  it.each(FACES)('are solved but for the last layer, with the cross on %s', (cross) => {
    for (const algorithm of Object.values(ORIENTATIONS)) {
      for (let round = 0; round < 10; round++) {
        const found = orientationScramble(solver, random, algorithm, cross);
        expectScramble(found, algorithm);
        expect(isFirstTwoDone(found.facelets, cross)).toBe(true);
        expect(isOriented(found.facelets, cross)).toBe(false);
        const reached = ways(
          found.facelets,
          algorithm,
          cross,
          (after) => isFirstTwoDone(after, cross) && isOriented(after, cross),
        );
        expect(reached.length).toBeGreaterThan(0);
      }
    }
  });

  it('come turned any way and in any order, as often', () => {
    const numbers = new Map<string, number>();
    const draw = cubesOf({ step: 'orientation', cross: 'D', algorithm: ORIENTATIONS.sune }, random);
    // 4! × 4! / 2 orders, from four sides.
    const counts = counted(1152, 40_000, () => {
      const facelets = draw()!;
      if (!numbers.has(facelets)) numbers.set(facelets, numbers.size);
      return numbers.get(facelets)!;
    });
    expect(numbers.size).toBe(1152);
    expect(surprise(counts)).toBeLessThan(4);
  }, 30_000);

  it('are refused for algorithms that break the first two layers', () => {
    for (const text of ["R U R'", "R U R' U'", 'F2 B2'])
      expect(() => orientationScramble(solver, random, moves(text))).toThrow(/algorithm/);
  });
});

describe('scrambles to train the permutation', () => {
  it.each(FACES)('are solved but for the order of the last layer, on %s', (cross) => {
    for (const algorithm of Object.values(PERMUTATIONS)) {
      for (let round = 0; round < 10; round++) {
        const found = permutationScramble(solver, random, algorithm, cross);
        expectScramble(found, algorithm);
        expect(isFirstTwoDone(found.facelets, cross)).toBe(true);
        expect(isOriented(found.facelets, cross)).toBe(true);
        const reached = ways(found.facelets, algorithm, cross, (after) =>
          [0, 1, 2, 3].some((quarters) => applied(after, adjusted(cross, quarters)) === SOLVED),
        );
        expect(reached.length).toBeGreaterThan(0);
      }
    }
  });

  it('come turned any way before and after', () => {
    const draw = cubesOf({ step: 'permutation', cross: 'D', algorithm: PERMUTATIONS.jay }, random);
    const numbers = new Map<string, number>();
    const counts = counted(16, 1600, () => {
      const facelets = draw()!;
      if (!numbers.has(facelets)) numbers.set(facelets, numbers.size);
      return numbers.get(facelets)!;
    });
    expect(numbers.size).toBe(16);
    expect(surprise(counts)).toBeLessThan(4);
  });

  it('are refused for algorithms that turn pieces over', () => {
    // Sune turns only corners over, and the last one (OLL 57) only edges.
    const edges = moves("R U R' U' R' L F R F' L'");
    for (const algorithm of [ORIENTATIONS.sune, moves("R U R'"), ORIENTATIONS.suit, edges])
      expect(() => permutationScramble(solver, random, algorithm)).toThrow(/algorithm/);
  });
});

describe('training with white down', () => {
  /** A half turn of the whole cube that keeps green in front: what `z2` does to each turn. */
  const HALF_TURN: Record<Face, Face> = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'F', B: 'B' };
  const held = (text: string) =>
    moves(text).map((move) => `${HALF_TURN[faceOf(move)]}${move.slice(1)}` as Move);

  it('solves the T permutation scrambled with white up', () => {
    for (let round = 0; round < 10; round++) {
      const { facelets } = permutationScramble(solver, random, PERMUTATIONS.tee);
      const solved = [0, 1, 2, 3].some((side) => {
        // Turning the last layer, which is on D, brings each side of it to the front; `y`
        // brings the sides of the whole cube, so a turn before and one after are enough.
        const before = moveOf('D', side);
        const start = before ? applied(facelets, [before]) : facelets;
        const after = applied(start, held("R U R' U' R' F R2 U' R' U' R U R' F'"));
        return [0, 1, 2, 3].some((last) => {
          const move = moveOf('D', last);
          return (move ? applied(after, [move]) : after) === SOLVED;
        });
      });
      expect(solved).toBe(true);
    }
  });

  it('inserts the pair of the slot at the front right, when that is the one', () => {
    let inserted = 0;
    for (let round = 0; round < 24; round++) {
      const { facelets } = pairScramble(solver, random, moves("R U' R'"));
      const isOurs = [0, 1, 2, 3].some((side) => {
        const before = moveOf('D', side);
        const start = before ? applied(facelets, [before]) : facelets;
        return isFirstTwoDone(applied(start, held("R U' R'")), 'U');
      });
      // With white down and green in front, the front right is the slot of green and orange.
      const ours = slotsOf('U').find((stickers) =>
        ['F', 'L'].every((face) => stickers.some((sticker) => SOLVED[sticker] === face)),
      );
      expect(isOurs).toBe(!inPlace(facelets, ours!));
      if (isOurs) inserted++;
    }
    expect(inserted).toBeGreaterThan(0);
    expect(inserted).toBeLessThan(24);
  });
});

describe('a training scramble', () => {
  it('is looked for in slices, and comes out the same', () => {
    const trainings: Training[] = [
      { step: 'cross', cross: 'any', length: 'from7' },
      { step: 'pair', cross: 'U', algorithm: PAIRS[0]! },
      { step: 'f2l', cross: 'U' },
      { step: 'orientation', cross: 'F', algorithm: ORIENTATIONS.suit },
      { step: 'permutation', cross: 'U', algorithm: PERMUTATIONS.aa },
    ];
    for (const training of trainings) {
      const whole = startTraining(solver, seeded(9), training);
      expect(whole.step(Infinity)).toBe(true);
      const sliced = startTraining(solver, seeded(9), training);
      let steps = 1;
      while (!sliced.step(0.01)) {
        steps++;
        expect(sliced.scramble()).toBeNull();
      }
      expect(steps).toBeGreaterThan(1);
      expect(sliced.scramble()).toEqual(whole.scramble());
      expect(sliced.step(0.01)).toBe(true);
    }
  });

  it('prepares the solver if it has to, also in slices', () => {
    const search = startTraining(createSolver(), seeded(9), { step: 'f2l', cross: 'U' });
    expect(search.step(1)).toBe(false);
    while (!search.step(8));
    expectScramble(search.scramble()!);
  });

  it('is different each time', () => {
    const draw = (training: Training) => {
      const search = startTraining(solver, random, training);
      search.step(Infinity);
      return search.scramble()!.scramble.join(' ');
    };
    const times = Array.from({ length: 100 });
    const aa: Training = { step: 'permutation', cross: 'U', algorithm: PERMUTATIONS.aa };
    expect(new Set(times.map(() => draw(aa))).size).toBeGreaterThan(90);
    // The same from every side: few cubes, so few ways if they were always looked for alike.
    const aitch: Training = { step: 'permutation', cross: 'U', algorithm: PERMUTATIONS.aitch };
    const many = Array.from({ length: 600 }, () => draw(aitch));
    expect(new Set(many).size).toBeGreaterThan(490);
  }, 30_000);

  it('does not have the algorithm in it, nor its inverse', () => {
    const algorithm = moves("R U R'");
    const run = (text: string) => containsRun(moves(text), algorithm);
    expect(run("F R U R' F")).toBe(true);
    expect(run('F R U R2 F')).toBe(false);
    expect(run("F2 R U R'")).toBe(true);
    expect(run("R' U R")).toBe(false);
    // Opposite faces commute, written either way.
    expect(containsRun(moves('F L R U'), moves('F R L U'))).toBe(true);
    expect(containsRun(moves("F L R U R'"), algorithm)).toBe(true);
    expect(containsRun(moves("F D' U R2"), moves("U D' R2"))).toBe(true);
    expect(containsRun(moves('F R2 L'), moves('R L'))).toBe(false);
    const avoided = runsToAvoid(algorithm).map((moved) => moved.join(' '));
    for (const text of ["R U R'", "R U' R'", "L D L'", "F R F'", "U B' U'"])
      expect(avoided).toContain(text);
    expect(new Set(avoided).size).toBe(48);
    expect(avoided).not.toContain("R' U R");
    // Quarters of the same face are one turn in a scramble.
    expect(runsToAvoid(moves("R U U R'")).map((moved) => moved.join(' '))).toContain("R U2 R'");
    // Too short to give anything away.
    expect(runsToAvoid(moves('R U'))).toEqual([]);
  });

  it('keeps the cube it is for', () => {
    const { scramble, facelets } = pairScramble(solver, random, PAIRS[1]!, 'R');
    expect(applied(facelets, inverted(scramble))).toBe(SOLVED);
    expect(isCrossDone(rotatedFacelets(facelets, TO_BOTTOM.R), 'D')).toBe(true);
    expect(faceletsOf(cubiesOf(facelets)!)).toBe(facelets);
  });
});
