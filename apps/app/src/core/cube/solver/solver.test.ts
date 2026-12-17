import * as cstimer from 'cstimer_module';
import { describe, expect, it } from 'vitest';

import {
  applied,
  FACES,
  inverted,
  merged,
  moveOf,
  parseMoves,
  SOLVED,
  turned,
  type Facelets,
  type Move,
} from '../state';
import { createBounds, readBound } from './bounds';
import {
  cornerOrderOf,
  createCoordinates,
  edgeOrderOf,
  edgeToCornerSymmetry,
  flipOf,
  LATE_TURNS,
  middleOrderOf,
  sliceOf,
  SYMMETRIC_TURN_OF_EIGHT,
  SYMMETRY_QUOTIENT,
  twistOf,
  type Job,
} from './coordinates';
import {
  cubiesOf,
  multiplyCorners,
  multiplyEdges,
  solvedCubies,
  TURNS,
  type Cubies,
} from './cubies';
import { createSolver } from './solver';
import { seeded } from './testing';

const moves = (text: string): Move[] => parseMoves(text)!;
const random = seeded(2024);
const solver = createSolver();
solver.prepare(Infinity);
const SUPERFLIP = applied(SOLVED, moves("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2"));

function expectSolved(facelets: Facelets, solution: Move[] | null, longest = 22): void {
  expect(solution).not.toBeNull();
  expect(applied(facelets, solution!)).toBe(SOLVED);
  expect(solution!.length).toBeLessThanOrEqual(longest);
  expect(merged(solution!)).toEqual(solution);
}

describe('the solver', () => {
  it('solves 2500 random cubes, nearly all in 21 turns at most', () => {
    let over = 0;
    for (let round = 0; round < 2500; round++) {
      const facelets = solver.randomCube(random);
      const solution = solver.solve(facelets);
      expectSolved(facelets, solution);
      if (solution!.length > 21) over++;
    }
    expect(over).toBeLessThan(80);
  }, 30_000);

  it('solves what csTimer scrambles', () => {
    for (let round = 0; round < 100; round++) {
      const facelets = applied(SOLVED, moves(cstimer.getScramble('333', 0).trim()));
      expectSolved(facelets, solver.solve(facelets));
    }
  }, 30_000);

  it('solves in as few turns a cube that is a turn or two away', () => {
    expect(solver.solve(SOLVED)).toEqual([]);
    for (const first of FACES)
      for (const second of FACES) {
        const once = applied(SOLVED, [first]);
        expect(solver.solve(once)).toEqual([`${first}'`]);
        const twice = turned(once, `${second}2`);
        expect(solver.solve(twice)!.length).toBeLessThanOrEqual(2);
        expectSolved(twice, solver.solve(twice));
      }
  });

  it('solves the cubes that are hard: the superflip and the ones around it', () => {
    expectSolved(SUPERFLIP, solver.solve(SUPERFLIP));
    for (const face of FACES)
      for (const quarters of [1, 2]) {
        const facelets = turned(SUPERFLIP, moveOf(face, quarters)!);
        expectSolved(facelets, solver.solve(facelets));
      }
  });

  it('refuses impossible cubes', () => {
    const corner = [...SOLVED];
    [corner[8], corner[9], corner[20]] = ['F', 'U', 'R'];
    const edge = [...SOLVED];
    [edge[5], edge[10]] = ['R', 'U'];
    const swap = [...SOLVED];
    [swap[10], swap[19]] = ['F', 'R'];
    for (const letters of [corner, edge, swap, ['U'], [...SOLVED, 'U'], Array<'U'>(54).fill('U')]) {
      expect(solver.solve(letters.join(''))).toBeNull();
      expect(solver.search(letters.join(''))).toBeNull();
      expect(solver.scrambleTo(letters.join(''))).toBeNull();
    }
  });

  it('scrambles a solved cube to another', () => {
    for (let round = 0; round < 50; round++) {
      const facelets = solver.randomCube(random);
      const scramble = solver.scrambleTo(facelets)!;
      expect(applied(SOLVED, scramble)).toBe(facelets);
      expect(scramble).toEqual(inverted(solver.solve(facelets)!));
    }
  });

  it('makes random cubes that are valid and all different', () => {
    const cubes = Array.from({ length: 500 }, () => solver.randomCube(random));
    expect(cubes.every((facelets) => cubiesOf(facelets) !== null)).toBe(true);
    expect(new Set(cubes).size).toBe(500);
  });
});

describe('searching in slices', () => {
  it('finds the same solution however many times it stops', () => {
    let steps = 0;
    for (let round = 0; round < 120; round++) {
      const facelets = solver.randomCube(random);
      // Long searches too, with many turns made before: 20 turns takes longer to find.
      const longest = round % 2 === 0 ? undefined : 20;
      const whole = solver.search(facelets, { longest })!;
      expect(whole.step(Infinity)).toBe(true);
      const sliced = solver.search(facelets, { longest })!;
      while (!sliced.step(0)) {
        steps++;
        expect(sliced.solution()).toBeNull();
      }
      expect(sliced.step(0)).toBe(true);
      expect(sliced.solution()).toEqual(whole.solution());
      expectSolved(facelets, sliced.solution(), longest ?? 22);
    }
    expect(steps).toBeGreaterThan(5000);
  }, 30_000);

  it('stops close to the time it was given', () => {
    const search = solver.search(SUPERFLIP, { longest: 21 })!;
    const before = performance.now();
    expect(search.step(5)).toBe(false);
    expect(performance.now() - before).toBeLessThan(250);
  });

  it('passes over what is not accepted', () => {
    for (let round = 0; round < 30; round++) {
      const facelets = applied(SOLVED, moves("R U2 F'"));
      const seen: string[] = [];
      const accepts = (solution: readonly Move[]) => {
        expect(applied(facelets, solution)).toBe(SOLVED);
        seen.push(solution.join(' '));
        return seen.length > round && solution.length >= 14;
      };
      const search = solver.search(facelets, { accepts })!;
      search.step(Infinity);
      expectSolved(facelets, search.solution());
      expect(search.solution()!.join(' ')).toBe(seen[seen.length - 1]);
      expect(seen.length).toBeGreaterThan(round);
      expect(search.solution()!.length).toBeGreaterThanOrEqual(14);
    }
  });

  it('gives up when it runs out of patience', () => {
    const search = solver.search(SUPERFLIP, { longest: 21, patience: 5000 })!;
    expect(search.step(Infinity)).toBe(true);
    expect(search.solution()).toBeNull();
    expect(search.step(Infinity)).toBe(true);
    expect(search.solution()).toBeNull();
  });

  it('gives up when there is no solution that short', () => {
    const search = solver.search(applied(SOLVED, moves("R U R' U'")), { longest: 3 })!;
    expect(search.step(Infinity)).toBe(true);
    expect(search.solution()).toBeNull();
  });
});

describe('making the tables', () => {
  it('in slices of 4 ms gives the same solver', () => {
    const sliced = createSolver();
    let slices = 1;
    while (!sliced.prepare(4)) slices++;
    expect(slices).toBeGreaterThan(5);
    expect(sliced.prepare(4)).toBe(true);
    for (let round = 0; round < 100; round++) {
      const facelets = solver.randomCube(random);
      expect(sliced.solve(facelets)).toEqual(solver.solve(facelets));
    }
  });

  it('can be left to the first search, also in slices', () => {
    const unprepared = createSolver();
    const facelets = solver.randomCube(random);
    const search = unprepared.search(facelets)!;
    expect(search.step(1)).toBe(false);
    expect(search.solution()).toBeNull();
    let steps = 1;
    while (!search.step(4)) steps++;
    expect(steps).toBeGreaterThan(8);
    expect(search.solution()).toEqual(solver.solve(facelets));
    expect(createSolver().solve(facelets)).toEqual(solver.solve(facelets));
  });

  const coordinates = createCoordinates();
  const bounds = createBounds(coordinates);
  const runAll = (jobs: readonly Job[], grain: (job: Job) => number) => {
    for (const job of jobs)
      for (let from = 0; from < job.count; from += grain(job))
        job.run(from, Math.min(from + grain(job), job.count));
  };
  runAll([...coordinates.jobs, ...bounds.jobs], (job) => job.grain);

  it('row by row gives the same tables, of 1 MB in all', () => {
    const others = createCoordinates();
    const otherBounds = createBounds(others);
    runAll([...others.jobs, ...otherBounds.jobs], (job) => Math.max(1, Math.floor(job.count / 7)));
    let bytes = 0;
    for (const [tables, again] of [
      [coordinates, others],
      [bounds, otherBounds],
    ] as const)
      for (const [name, table] of Object.entries(tables)) {
        if (!ArrayBuffer.isView(table)) continue;
        bytes += table.byteLength;
        const twin = (again as unknown as Record<string, ArrayBufferView>)[name]!;
        expect(Buffer.compare(Buffer.from(table.buffer), Buffer.from(twin.buffer))).toBe(0);
      }
    expect(bytes).toBeLessThan(1_050_000);
  });

  /** The cube that some random turns make of a solved one. */
  function walked(turns: readonly number[], length: number): Cubies {
    let cube = solvedCubies();
    for (let step = 0; step < length; step++) {
      const turn = TURNS[turns[Math.floor(random() * turns.length)]!]!;
      const next = solvedCubies();
      multiplyCorners(cube, turn, next);
      multiplyEdges(cube, turn, next);
      cube = next;
    }
    return cube;
  }

  it('knows how many turns are left at least, and never too many', () => {
    const { flipClassOf, twistClassOf, orderClassOf, sliceSeen, middleSeen } = coordinates;
    const solved = solvedCubies();
    for (let round = 0; round < 20_000; round++) {
      const length = round % 12;
      const cube = walked([...TURNS.keys()], length);
      const twist = twistClassOf[twistOf(cube)]!;
      const flip = flipClassOf[flipOf(cube)]!;
      const byTwist = sliceSeen[(sliceOf(cube) << 3) | (twist & 7)]!;
      const byFlip = sliceSeen[(sliceOf(cube) << 3) | (flip & 7)]!;
      const flipSeen = coordinates.flipOfClass[flip ^ (twist & 7)]!;
      const least = Math.max(
        readBound(bounds.sliceTwist, (twist >> 3) * 495 + byTwist),
        readBound(bounds.sliceFlip, (flip >> 3) * 495 + byFlip),
        readBound(bounds.flipTwist, ((twist >> 3) << 11) | flipSeen),
      );
      expect(least).toBeLessThanOrEqual(length);

      const late = walked(LATE_TURNS.slice(0, 10), length);
      const corners = edgeToCornerSymmetry(orderClassOf[cornerOrderOf(late)]!);
      const edges = orderClassOf[edgeOrderOf(late)]!;
      const middle = middleSeen[(middleOrderOf(late) << 4) | (corners & 15)]!;
      const relative = SYMMETRY_QUOTIENT[((edges & 15) << 4) | (corners & 15)]!;
      const combination = coordinates.combinationOfOrder[corners >> 4]!;
      const seen = coordinates.combinationSeen[(combination << 4) | relative]!;
      const leastLate = Math.max(
        readBound(bounds.middleCorners, (corners >> 4) * 24 + middle),
        readBound(bounds.combinationEdges, (edges >> 4) * 140 + seen),
      );
      expect(leastLate).toBeLessThanOrEqual(length);
      expect(edges >> 4 === 0 && corners >> 4 === 0 && middleOrderOf(late) === 0).toBe(
        late.corners.join() === solved.corners.join() && late.edges.join() === solved.edges.join(),
      );
    }
  });

  it('knows exactly how many: some turn leads to one less, and none to two', () => {
    const { flipClassOf, flipOfClass, flipAfter, twistAfter, sliceAfter, sliceSeen } = coordinates;
    const { middleAfter, middleSeen, combinationAfter, combinationSeen } = coordinates;
    const { cornerAfter, edgeAfter } = coordinates;
    const slice = (raw: number, turn: number, symmetry: number) =>
      sliceSeen[(sliceAfter[raw * 18 + turn]! << 3) | symmetry]!;
    const flipOfRaw = (raw: number, turn: number, symmetry: number) => {
      const own = flipClassOf[raw]!;
      const seen = SYMMETRIC_TURN_OF_EIGHT[(turn << 3) | (own & 7)]!;
      return flipOfClass[flipAfter[(own >> 3) * 18 + seen]! ^ (own & 7) ^ symmetry]!;
    };
    const middle = (raw: number, turn: number, symmetry: number) =>
      middleSeen[(middleAfter[raw * 10 + turn]! << 4) | symmetry]!;
    const combination = (raw: number, turn: number, symmetry: number) =>
      combinationSeen[(combinationAfter[raw * 10 + turn]! << 4) | symmetry]!;
    const shapes = [
      { table: bounds.sliceTwist, raws: 495, after: twistAfter, next: slice, farthest: 9 },
      { table: bounds.sliceFlip, raws: 495, after: flipAfter, next: slice, farthest: 9 },
      { table: bounds.flipTwist, raws: 2048, after: twistAfter, next: flipOfRaw, farthest: 9 },
      { table: bounds.middleCorners, raws: 24, after: cornerAfter, next: middle, farthest: 14 },
      {
        table: bounds.combinationEdges,
        raws: 140,
        after: edgeAfter,
        next: combination,
        farthest: 13,
      },
    ];
    for (const { table, raws, after, next, farthest } of shapes) {
      const turns = raws === 24 || raws === 140 ? 10 : 18;
      const bits = turns === 10 ? 4 : 3;
      const rows = after.length / turns;
      let wrong = 0;
      // One in seven: all of them would take long, and a mistake isn't alone.
      for (let index = 1; index < rows * raws; index += 7) {
        const own = readBound(table, index);
        const row = Math.floor(index / raws);
        let least = 99;
        for (let turn = 0; turn < turns; turn++) {
          const reached = after[row * turns + turn]!;
          const raw = next(index % raws, turn, reached & ((1 << bits) - 1));
          least = Math.min(least, readBound(table, (reached >> bits) * raws + raw));
        }
        if (own === 0 ? least > 1 : own <= farthest ? least !== own - 1 : least < farthest) wrong++;
      }
      expect(wrong).toBe(0);
    }
  });
});
