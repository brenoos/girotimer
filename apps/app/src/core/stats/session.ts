import { DNF, solveValue, type BestAverage, type TimedSolve } from './averages';
import { ao, bestOf, currentOf, measureName, type Measure } from './measures';

export type SessionStats = {
  count: number;
  /** Solves that are not DNF. */
  validCount: number;
  /** Best single in ms (with +2 applied), null when every solve is a DNF. */
  best: number | null;
  /** Index (oldest first) of the best single. */
  bestIndex: number | null;
  worst: number | null;
  /** Mean of all non-DNF solves. */
  mean: number | null;
  /** Population standard deviation of non-DNF solves. */
  standardDeviation: number | null;
  /** Current value of each measure, by its name ("ao5", "mo3"). */
  current: Record<string, number | null>;
  /** Best window of each measure, by its name. */
  bestAverages: Record<string, BestAverage | null>;
};

const DEFAULT_MEASURES = [ao(5), ao(12), ao(100)];

/** Everything the Stats screen shows, from solves ordered oldest first. */
export function computeSessionStats(
  solves: readonly TimedSolve[],
  measures: readonly Measure[] = DEFAULT_MEASURES,
): SessionStats {
  const values = solves.map(solveValue);
  let best: number | null = null;
  let bestIndex: number | null = null;
  let worst: number | null = null;
  let sum = 0;
  let valid = 0;

  values.forEach((value, index) => {
    if (value === DNF) return;
    valid++;
    sum += value;
    if (best === null || value < best) {
      best = value;
      bestIndex = index;
    }
    if (worst === null || value > worst) worst = value;
  });

  const mean = valid > 0 ? sum / valid : null;
  let standardDeviation: number | null = null;
  if (mean !== null) {
    let squares = 0;
    for (const value of values) if (value !== DNF) squares += (value - mean) ** 2;
    standardDeviation = Math.sqrt(squares / valid);
  }

  const current: SessionStats['current'] = {};
  const bestAverages: SessionStats['bestAverages'] = {};
  for (const measure of measures) {
    const name = measureName(measure);
    current[name] = currentOf(solves, measure);
    bestAverages[name] = bestOf(solves, measure);
  }

  return {
    count: solves.length,
    validCount: valid,
    best,
    bestIndex,
    worst,
    mean,
    standardDeviation: standardDeviation,
    current,
    bestAverages,
  };
}
