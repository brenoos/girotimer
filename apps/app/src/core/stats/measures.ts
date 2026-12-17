import {
  bestAverage,
  bestMean,
  currentAverage,
  currentMean,
  meanOf,
  trimmedAverage,
  type BestAverage,
  type TimedSolve,
} from './averages';

/**
 * A statistic over a window of consecutive solves: a trimmed average
 * (ao5, ao12…) or a plain mean (mo3, the WCA format for 6x6 and 7x7).
 */
export type Measure = { kind: 'average' | 'mean'; size: number };

export const ao = (size: number): Measure => ({ kind: 'average', size });
export const mo = (size: number): Measure => ({ kind: 'mean', size });

/** "ao5", "mo3": the usual cubing name, the same in every language. */
export function measureName(measure: Measure): string {
  return `${measure.kind === 'mean' ? 'mo' : 'ao'}${measure.size}`;
}

/** Puzzles whose WCA format is a mean of 3 instead of an average of 5. */
const MEAN_OF_THREE = new Set(['666', '777']);

/**
 * What a session shows, headline first: mo3 for 6x6/7x7 and ao5 otherwise,
 * then ao12 and ao100, with ao50 and ao1000 when longer averages are on.
 */
export function measuresFor(puzzle: string, longAverages: boolean): Measure[] {
  const averages = longAverages ? [5, 12, 50, 100, 1000] : [5, 12, 100];
  const list = averages.map(ao);
  return MEAN_OF_THREE.has(puzzle) ? [mo(3), ...list] : list;
}

/** The measure over the last solves, or null when there aren't enough. */
export function currentOf(solves: readonly TimedSolve[], measure: Measure): number | null {
  return measure.kind === 'mean'
    ? currentMean(solves, measure.size)
    : currentAverage(solves, measure.size);
}

/** The best window of the measure, or null when there aren't enough solves. */
export function bestOf(solves: readonly TimedSolve[], measure: Measure): BestAverage | null {
  return measure.kind === 'mean'
    ? bestMean(solves, measure.size)
    : bestAverage(solves, measure.size);
}

/** The measure of exactly these results. */
export function valueOf(values: readonly number[], kind: Measure['kind']): number {
  return kind === 'mean' ? meanOf(values) : trimmedAverage(values);
}
