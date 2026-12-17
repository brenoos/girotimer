/**
 * Solves a 3x3 in 21 turns at most, rarely 22, counting a half turn as one: Kociemba's
 * two phases. Ported from Shuang Chen's min2phase (MIT). Copyright (c) 2023 Chen Shuang.
 *
 * Its tables take 1.0 MB (0.35 more for the crosses, in cross.ts) and a while to make
 * (1.6 s without a JIT on a computer), so they are made in slices. After that a solution
 * takes 10 ms on average without a JIT, and now and then ten times as much, so it can be
 * looked for in slices too.
 */

import { inverted, type Facelets, type Move } from '../state';
import { createBounds } from './bounds';
import { createCoordinates } from './coordinates';
import { cubiesOf, faceletsOf, randomCubies, type Random } from './cubies';
import { createSearch, now, type Search, type SearchOptions } from './search';

export type { Random } from './cubies';
export type { Search, SearchOptions } from './search';

/** The most turns a solution has. Every cube can be solved in 20, but that takes long to find. */
export const LONGEST = 22;
/**
 * For 21 turns, this much patience, which one cube in 70 wears out (the ones around the
 * superflip, which would take a minute); then 22, which take no time.
 */
const PATIENCE = 20_000;

export type Solver = {
  /** Makes the tables for about this long. True when they are done. */
  prepare: (budgetMs: number) => boolean;
  /**
   * Looks for a solution a slice at a time, making the tables first if they aren't: of 21
   * turns, or 22 if that takes too long. Null for a cube that turns can't lead to.
   */
  search: (facelets: Facelets, options?: SearchOptions) => Search | null;
  /** The whole search at once. */
  solve: (facelets: Facelets) => Move[] | null;
  /** Turns that take a solved cube there. */
  scrambleTo: (facelets: Facelets) => Move[] | null;
  /** Any cube, all equally likely. */
  randomCube: (random: Random) => Facelets;
};

export function createSolver(): Solver {
  const coordinates = createCoordinates();
  const bounds = createBounds(coordinates);
  const jobs = [...coordinates.jobs, ...bounds.jobs];
  let jobIndex = 0;
  let row = 0;

  function prepare(budgetMs: number): boolean {
    const deadline = now() + budgetMs;
    for (let job = jobs[jobIndex]; job; job = jobs[jobIndex]) {
      const end = Math.min(row + job.grain, job.count);
      job.run(row, end);
      row = end;
      if (row === job.count) {
        jobIndex++;
        row = 0;
      }
      if (now() >= deadline) break;
    }
    return jobIndex === jobs.length;
  }

  function search(facelets: Facelets, options: SearchOptions = {}): Search | null {
    const cubies = cubiesOf(facelets);
    if (!cubies) return null;
    const { longest, patience, accepts } = options;
    const started = (most: number, cubes?: number) =>
      createSearch(coordinates, bounds, cubies, { longest: most, patience: cubes, accepts });
    let current: Search | null = null;
    let last: Search | null = null;
    return {
      step(budgetMs) {
        const deadline = now() + budgetMs;
        if (!prepare(budgetMs)) return false;
        current ??=
          longest === undefined ? started(LONGEST - 1, PATIENCE) : started(longest, patience);
        if (!current.step(deadline - now())) return false;
        if (longest !== undefined || last || current.solution()) return true;
        current = last = started(LONGEST);
        return current.step(deadline - now());
      },
      solution: () => current?.solution() ?? null,
    };
  }

  function solve(facelets: Facelets): Move[] | null {
    const found = search(facelets);
    found?.step(Infinity);
    return found?.solution() ?? null;
  }

  return {
    prepare,
    search,
    solve,
    scrambleTo: (facelets) => {
      const solution = solve(facelets);
      return solution && inverted(solution);
    },
    randomCube: (random) => faceletsOf(randomCubies(random)),
  };
}
