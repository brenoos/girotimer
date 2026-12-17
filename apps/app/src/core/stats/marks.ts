import { DNF, solveValue, type TimedSolve } from './averages';
import { bestOf, measureName, type Measure } from './measures';

/** A worst time says something only once there are as many as in an ao5. */
export const WORST_FROM = 5;

type Identified = TimedSolve & { id: string };

/**
 * The session's best and worst single (DNFs don't count), as the list colors
 * them. With a single counted solve it is only the best, and with fewer
 * solves than an ao5 there is no worst yet: with two, one is always "worst".
 */
export function singleMarks(solves: readonly Identified[]): { best?: string; worst?: string } {
  let best: Identified | undefined;
  let worst: Identified | undefined;
  for (const solve of solves) {
    const value = solveValue(solve);
    if (value === DNF) continue;
    if (!best || value < solveValue(best)) best = solve;
    if (!worst || value > solveValue(worst)) worst = solve;
  }
  const marked = solves.length >= WORST_FROM && worst !== undefined && worst !== best;
  return { best: best?.id, worst: marked ? worst?.id : undefined };
}

/** What one solve is in its session, for its own sheet. */
export type SolvePlace = {
  mark: 'best' | 'worst' | null;
  /** The headline measure ("ao5") when the solve is part of its best window. */
  inBest: string | null;
};

/** `solves` is the whole session, oldest first; `headline` its first measure. */
export function placeOf(solves: readonly Identified[], id: string, headline: Measure): SolvePlace {
  const marks = singleMarks(solves);
  const mark = marks.best === id ? 'best' : marks.worst === id ? 'worst' : null;
  const best = bestOf(solves, headline);
  const index = solves.findIndex((solve) => solve.id === id);
  const inBest =
    best !== null &&
    best.value !== DNF &&
    index >= best.start &&
    index < best.start + headline.size;
  return { mark, inBest: inBest ? measureName(headline) : null };
}
