import type { Penalty } from '../format/time';

/** The minimum a solve needs for statistics. Order: oldest first. */
export type TimedSolve = { timeMs: number; penalty: Penalty };

/** DNF is represented as +Infinity so it sorts as the worst result. */
export const DNF = Number.POSITIVE_INFINITY;

/** Effective result of a solve in ms: +2 adds two seconds, DNF is Infinity. */
export function solveValue(solve: TimedSolve): number {
  if (solve.penalty === 'dnf') return DNF;
  if (solve.penalty === 'plus2') return solve.timeMs + 2000;
  return solve.timeMs;
}

/** How many results are dropped at each end of an average of `n` (WCA: 5%, rounded up). */
export function trimCount(size: number): number {
  return Math.ceil(size * 0.05);
}

/**
 * Trimmed average of exactly `values.length` results, WCA style: drop the
 * best and worst `trimCount(n)` results and take the mean of the rest.
 * More DNFs than can be trimmed makes the whole average a DNF.
 */
export function trimmedAverage(values: readonly number[]): number {
  const size = values.length;
  if (size === 0) return Number.NaN;
  const trim = trimCount(size);
  const sorted = [...values].sort((first, second) => first - second);
  const kept = sorted.slice(trim, size - trim);
  if (kept.some((value) => value === DNF)) return DNF;
  return kept.reduce((sum, value) => sum + value, 0) / kept.length;
}

/** Average of the last `n` solves, or null when there aren't enough. */
export function currentAverage(solves: readonly TimedSolve[], size: number): number | null {
  if (solves.length < size) return null;
  return trimmedAverage(solves.slice(solves.length - size).map(solveValue));
}

export type BestAverage = {
  value: number;
  /** Index of the first solve of the best window. */
  start: number;
};

/**
 * Best average of `n` over every window of consecutive solves.
 *
 * Keeps the window sorted (binary insert/remove), so each step costs O(n)
 * instead of re-sorting: about 2M operations for Ao100 over 20k solves.
 */
export function bestAverage(solves: readonly TimedSolve[], size: number): BestAverage | null {
  if (solves.length < size) return null;
  const trim = trimCount(size);
  const values = solves.map(solveValue);
  const window = values.slice(0, size).sort((first, second) => first - second);

  const evaluate = (): number => {
    if (window[size - trim - 1] === DNF) return DNF;
    let sum = 0;
    for (let index = trim; index < size - trim; index++) sum += window[index]!;
    return sum / (size - 2 * trim);
  };

  let best: BestAverage = { value: evaluate(), start: 0 };
  for (let start = 1; start + size <= values.length; start++) {
    removeSorted(window, values[start - 1]!);
    insertSorted(window, values[start + size - 1]!);
    const value = evaluate();
    if (value < best.value) best = { value, start };
  }
  return best;
}

function lowerBound(sorted: number[], value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

function insertSorted(sorted: number[], value: number) {
  sorted.splice(lowerBound(sorted, value), 0, value);
}

function removeSorted(sorted: number[], value: number) {
  sorted.splice(lowerBound(sorted, value), 1);
}

/**
 * Which solves in a window were trimmed (shown in parentheses when sharing).
 * Ties go to the earliest solve, so exactly `trimCount` per side are marked.
 */
export function trimmedIndexes(values: readonly number[]): Set<number> {
  const trim = trimCount(values.length);
  const order = values
    .map((value, index) => index)
    .sort((first, second) => values[first]! - values[second]! || first - second);
  return new Set([...order.slice(0, trim), ...order.slice(order.length - trim)]);
}

/** Plain mean of the given results; any DNF makes it a DNF (WCA mean of 3). */
export function meanOf(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  if (values.includes(DNF)) return DNF;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Mean of the last `size` solves, or null when there aren't enough. */
export function currentMean(solves: readonly TimedSolve[], size: number): number | null {
  if (solves.length < size) return null;
  return meanOf(solves.slice(solves.length - size).map(solveValue));
}

/** Best mean of `size` over every window of consecutive solves, with a running sum. */
export function bestMean(solves: readonly TimedSolve[], size: number): BestAverage | null {
  if (solves.length < size) return null;
  const values = solves.map(solveValue);
  let sum = 0;
  let dnfCount = 0;
  const add = (value: number, sign: 1 | -1) => {
    if (value === DNF) dnfCount += sign;
    else sum += sign * value;
  };
  for (let index = 0; index < size; index++) add(values[index]!, 1);
  const evaluate = () => (dnfCount > 0 ? DNF : sum / size);

  let best: BestAverage = { value: evaluate(), start: 0 };
  for (let start = 1; start + size <= values.length; start++) {
    add(values[start - 1]!, -1);
    add(values[start + size - 1]!, 1);
    const value = evaluate();
    if (value < best.value) best = { value, start };
  }
  return best;
}
