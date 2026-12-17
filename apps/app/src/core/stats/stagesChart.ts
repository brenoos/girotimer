import type { Spread } from './stages';

/** Round distances between the marks of an axis, in milliseconds. */
const GAPS = [
  100, 200, 250, 500, 1_000, 2_000, 5_000, 10_000, 20_000, 30_000, 60_000, 120_000, 300_000,
  600_000, 1_200_000, 1_800_000, 3_600_000,
];
/** About how many of those distances fit. */
const MOST_GAPS = 3.2;

export type Axis = { bottom: number; top: number; gap: number; marks: number[] };

/** An axis with round marks that holds every value (the missing ones are left out). */
export function axisOf(...series: readonly (readonly (number | null)[])[]): Axis {
  let low = Infinity;
  let high = -Infinity;
  for (const values of series) {
    for (const value of values) {
      if (value === null) continue;
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
  }
  if (low > high) return { bottom: 0, top: GAPS[0]!, gap: GAPS[0]!, marks: [0, GAPS[0]!] };
  const gap = GAPS.find((size) => (high - low) / size <= MOST_GAPS) ?? GAPS[GAPS.length - 1]!;
  const bottom = Math.floor(low / gap) * gap;
  const top = Math.max(bottom + gap, Math.ceil(high / gap) * gap);
  const marks: number[] = [];
  for (let mark = bottom; mark <= top; mark += gap) marks.push(mark);
  return { bottom, top, gap, marks };
}

/** A mark of the axis, with no more decimals than the marks need: "5.5", "12", "1:30". */
export function axisLabel(mark: number, gap: number): string {
  const decimals = gap % 1000 === 0 ? 0 : gap % 100 === 0 ? 1 : 2;
  if (mark < 60_000) return (mark / 1000).toFixed(decimals);
  const minutes = Math.floor(mark / 60_000);
  const seconds = ((mark % 60_000) / 1000).toFixed(decimals);
  return `${minutes}:${seconds.padStart(decimals === 0 ? 2 : decimals + 3, '0')}`;
}

/** A value and its place in the series. */
export type Point = { index: number; value: number };

/**
 * A series in runs of points to be joined, split where a value is missing. With
 * more values than the screen can tell apart, only the least and the greatest of
 * each of `columns` parts are kept, so what is drawn looks the same.
 */
export function runsOf(values: readonly (number | null)[], columns: number): Point[][] {
  const size = Math.max(1, values.length / Math.max(1, columns));
  const everything = size <= 2;
  const runs: Point[][] = [];
  let run: Point[] = [];
  let column = -1;
  let least: Point | null = null;
  let greatest: Point | null = null;

  const closeColumn = () => {
    if (!least || !greatest) return;
    if (least.index === greatest.index) run.push(least);
    else if (least.index < greatest.index) run.push(least, greatest);
    else run.push(greatest, least);
    least = null;
    greatest = null;
  };
  const closeRun = () => {
    closeColumn();
    if (run.length > 0) runs.push(run);
    run = [];
  };

  values.forEach((value, index) => {
    if (value === null) {
      // Among thousands, one that is missing would only be a crack in the line.
      if (everything) closeRun();
      return;
    }
    const point = { index, value };
    if (everything) {
      run.push(point);
      return;
    }
    const next = Math.floor(index / size);
    if (next !== column) closeColumn();
    column = next;
    if (!least || value < least.value) least = point;
    if (!greatest || value > greatest.value) greatest = point;
  });
  closeRun();
  return runs;
}

/** Where a spread is drawn, from 0 to 1: its median in the middle. */
export type SpreadPlace = { low: number; lower: number; upper: number; high: number };

/**
 * Each spread against its own median, all on one scale, so a long stage and a
 * short one can be compared: what strays the most reaches the edge.
 */
export function placeSpreads(spreads: readonly (Spread | null)[]): (SpreadPlace | null)[] {
  const strays = (value: number, { median }: Spread) => (median > 0 ? value / median - 1 : 0);
  let widest = 0;
  for (const spread of spreads) {
    if (!spread) continue;
    widest = Math.max(widest, strays(spread.high, spread), -strays(spread.low, spread));
  }
  return spreads.map((spread) => {
    if (!spread) return null;
    const at = (value: number) => (widest > 0 ? strays(value, spread) / widest / 2 : 0) + 0.5;
    return {
      low: at(spread.low),
      lower: at(spread.lower),
      upper: at(spread.upper),
      high: at(spread.high),
    };
  });
}
