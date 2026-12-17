import {
  applied,
  faceOf,
  FACES,
  inverted,
  moveOf,
  OPPOSITE,
  SOLVED,
  type Face,
  type Facelets,
  type Move,
} from '../cube/state';
import {
  cubiesOf,
  faceletsOf,
  inverseCubies,
  multiplyCorners,
  multiplyEdges,
  randomBelow,
  solvedCubies,
  type Random,
} from '../cube/solver/cubies';
import type { Search, Solver } from '../cube/solver/solver';
import { containsRun } from '../cube/solver/training';

/**
 * The cube that the turns between two others make of a solved one; null when
 * one of them isn't a cube.
 */
export function between(from: Facelets, to: Facelets): Facelets | null {
  const start = cubiesOf(from);
  const end = cubiesOf(to);
  if (!start || !end) return null;
  const product = solvedCubies();
  const back = inverseCubies(start);
  multiplyCorners(back, end, product);
  multiplyEdges(back, end, product);
  return faceletsOf(product);
}

/** Two turns of a face that come together, or with only the opposite face between them. */
function repeats(moves: readonly Move[]): boolean {
  return moves.some((move, index) => {
    const before = index > 0 ? faceOf(moves[index - 1]!) : null;
    if (before === faceOf(move)) return true;
    return (
      before === OPPOSITE[faceOf(move)] && index > 1 && faceOf(moves[index - 2]!) === faceOf(move)
    );
  });
}

/** How many turns come before the solver's, so a cube near the goal isn't led by the algorithm. */
const TURNS_BEFORE = 2;

/** Random turns, each of another axis than the one before; the first not on the cross's. */
function randomMoves(random: Random, cross: Face): Move[] {
  const moves: Move[] = [];
  let last = cross;
  while (moves.length < TURNS_BEFORE) {
    const faces = FACES.filter((face) => face !== last && face !== OPPOSITE[last]);
    last = faces[randomBelow(random, faces.length)]!;
    moves.push(moveOf(last, 1 + randomBelow(random, 3))!);
  }
  return moves;
}

export type WaySearch = {
  /** Goes on for about this long. True when it's over. */
  step: (budgetMs: number) => boolean;
  /** The turns from one cube to the other; null when there are none: one isn't a cube. */
  way: () => Move[] | null;
};

/**
 * Looks for turns from where a cube is to where a case begins, a slice at a time.
 * As in a scramble to train (`solver/training`), none of `avoided` is in them.
 */
export function startWay(
  solver: Solver,
  random: Random,
  from: Facelets,
  to: Facelets,
  avoided: readonly (readonly Move[])[],
): WaySearch {
  const cube = between(from, to);
  let before: Move[] = [];
  let search: Search | null = null;
  let found: Move[] | null = null;
  const wayBy = (rest: readonly Move[]) => inverted([...before, ...rest]);
  return {
    step(budgetMs) {
      if (cube === null || found !== null || cube === SOLVED) return true;
      if (search === null) {
        before = randomMoves(random, 'U');
        search = solver.search(applied(cube, before), {
          accepts: (rest) => {
            const way = wayBy(rest);
            return !repeats(way) && !avoided.some((run) => containsRun(way, run));
          },
        });
      }
      if (search === null) return true;
      if (!search.step(budgetMs)) return false;
      const rest = search.solution();
      search = null;
      if (rest === null) return false;
      found = wayBy(rest);
      return true;
    },
    way: () => (cube === SOLVED ? [] : found),
  };
}
