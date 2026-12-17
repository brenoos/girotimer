import { describe, expect, it } from 'vitest';

import { caseFacelets, caseNamed } from '../cube/cases';
import { applied, faceOf, OPPOSITE, parseMoves, SOLVED } from '../cube/state';
import { createSolver } from '../cube/solver/solver';
import { seeded } from '../cube/solver/testing';
import { containsRun, runsToAvoid } from '../cube/solver/training';
import { between, startWay } from './way';

const solver = createSolver();
const wayOf = (
  from: string,
  to: string,
  avoided: Parameters<typeof startWay>[4] = [],
  seed = 1,
) => {
  const search = startWay(solver, seeded(seed), from, to, avoided);
  while (!search.step(50));
  return search.way();
};

describe('between two cubes', () => {
  it('are the turns that lead from one to the other', () => {
    const start = applied(SOLVED, parseMoves("R U2 F' L")!);
    const moves = parseMoves("D B2 R' U")!;
    expect(between(start, applied(start, moves))).toBe(applied(SOLVED, moves));
    expect(between(start, start)).toBe(SOLVED);
  });

  it('is nothing when one is not a cube', () => {
    const flipped = [...SOLVED];
    [flipped[7], flipped[19]] = [flipped[19]!, flipped[7]!];
    expect(between(flipped.join(''), SOLVED)).toBeNull();
    expect(between(SOLVED, flipped.join(''))).toBeNull();
  });
});

describe('the way to a case', () => {
  it('leads there from anywhere', () => {
    const random = seeded(9);
    for (let index = 0; index < 12; index++) {
      const from = solver.randomCube(random);
      const to = solver.randomCube(random);
      const way = wayOf(from, to, [], index)!;
      expect(applied(from, way)).toBe(to);
      expect(way.length).toBeLessThanOrEqual(24);
      expect(way.some((move, place) => place > 0 && faceOf(way[place - 1]!) === faceOf(move))).toBe(
        false,
      );
      expect(
        way.some(
          (move, place) =>
            place > 1 &&
            faceOf(way[place - 2]!) === faceOf(move) &&
            OPPOSITE[faceOf(way[place - 1]!)] === faceOf(move),
        ),
      ).toBe(false);
    }
  });

  it('is never the algorithm, from a cube that is almost there', () => {
    const item = caseNamed('PLL T')!;
    const avoided = runsToAvoid(item.algorithm);
    for (let seed = 0; seed < 8; seed++) {
      const way = wayOf(SOLVED, caseFacelets(item), avoided, seed)!;
      expect(applied(SOLVED, way)).toBe(caseFacelets(item));
      expect(avoided.some((run) => containsRun(way, run))).toBe(false);
    }
  });

  it('has nothing of what is avoided, where it would', () => {
    const from = solver.randomCube(seeded(4));
    const to = solver.randomCube(seeded(5));
    const free = wayOf(from, to, [], 6)!;
    const run = free.slice(4, 8);
    const avoiding = wayOf(from, to, [run], 6)!;
    expect(applied(from, avoiding)).toBe(to);
    expect(containsRun(avoiding, run)).toBe(false);
  });

  it('is another each time', () => {
    const to = caseFacelets(caseNamed('OLL 33')!);
    const ways = new Set([1, 2, 3, 4].map((seed) => wayOf(SOLVED, to, [], seed)!.join(' ')));
    expect(ways.size).toBe(4);
  });

  it('is none when it is there, or there is no such cube', () => {
    expect(wayOf(SOLVED, SOLVED)).toEqual([]);
    // There is nothing to look for.
    expect(startWay(solver, seeded(1), SOLVED, SOLVED, []).step(0)).toBe(true);
    const flipped = [...SOLVED];
    [flipped[7], flipped[19]] = [flipped[19]!, flipped[7]!];
    expect(wayOf(flipped.join(''), SOLVED)).toBeNull();
  });
});
