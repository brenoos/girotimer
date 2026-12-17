import { DNF, solveValue, type TimedSolve } from './averages';
import { bestOf, currentOf, measureName, type Measure } from './measures';

/** A best the last solve just set: "single", "ao5", "mo3"… and its value in ms. */
export type NewRecord = { name: string; value: number };

/**
 * The bests the last solve set, single first. Only a best that beats an
 * earlier one counts: a session's first time (or first ao5) is not news.
 */
export function newRecords(
  solves: readonly TimedSolve[],
  measures: readonly Measure[],
): NewRecord[] {
  const last = solves[solves.length - 1];
  if (!last) return [];
  const earlier = solves.slice(0, -1);
  const records: NewRecord[] = [];

  const single = solveValue(last);
  const bestSingle = earlier.reduce((best, solve) => Math.min(best, solveValue(solve)), DNF);
  if (single < bestSingle && bestSingle !== DNF) records.push({ name: 'single', value: single });

  for (const measure of measures) {
    const value = currentOf(solves, measure);
    const best = bestOf(earlier, measure);
    if (value === null || best === null || best.value === DNF) continue;
    if (value < best.value) records.push({ name: measureName(measure), value });
  }
  return records;
}
