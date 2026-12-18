import { DNF, solveValue, type TimedSolve } from './averages';
import { valueOf, type Measure } from './measures';

/**
 * The measure ending at each solve (oldest first): null until there are
 * `size` solves, Infinity when that window is a DNF. Used for chart lines.
 */
export function rollingAverages(
  solves: readonly TimedSolve[],
  size: number,
  kind: Measure['kind'] = 'average',
): (number | null)[] {
  const values = solves.map(solveValue);
  return values.map((_, index) =>
    index + 1 < size ? null : valueOf(values.slice(index + 1 - size, index + 1), kind),
  );
}

/** Median of the given values, or null when empty. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((first, second) => first - second);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** Value below which a share `q` (0–1) of the values fall, by nearest rank. */
export function quantile(values: readonly number[], share: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((first, second) => first - second);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1));
  return sorted[index]!;
}

export type Bin = { from: number; to: number; count: number };

/**
 * Splits finite values into `bins` equal ranges from the fastest time to the
 * 95th percentile; slower outliers are counted in the last bin so one bad
 * solve doesn't squash the chart. DNFs (Infinity) are ignored.
 */
export function histogram(values: readonly number[], bins: number): Bin[] {
  const finite = values.filter((value) => value !== DNF && Number.isFinite(value));
  if (finite.length === 0 || bins < 1) return [];
  // A loop, not Math.min(...finite): a history imported from csTimer can have
  // more values than a call takes arguments.
  let low = Infinity;
  let slowest = -Infinity;
  for (const value of finite) {
    if (value < low) low = value;
    if (value > slowest) slowest = value;
  }
  const high = finite.length >= 20 ? quantile(finite, 0.95)! : slowest;
  if (high === low) return [{ from: low, to: high, count: finite.length }];

  const width = (high - low) / bins;
  const result: Bin[] = Array.from({ length: bins }, (_, index) => ({
    from: low + index * width,
    to: low + (index + 1) * width,
    count: 0,
  }));
  for (const value of finite) {
    const index = Math.min(bins - 1, Math.floor((value - low) / width));
    result[index]!.count++;
  }
  return result;
}
