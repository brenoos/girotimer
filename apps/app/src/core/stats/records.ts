import { DNF, solveValue, type TimedSolve } from './averages';
import { bestOf, currentOf, measureName, type Measure } from './measures';

/** A best the last solve just set: "single", "ao5", "mo3"… and its value in ms. */
export type NewRecord = { name: string; value: number };

/**
 * The bests of a list of solves, kept so the next solve is compared only with
 * the windows that end on it: in a session of 130 thousand solves, finding
 * them all again held the timer's key for a second.
 */
export type Bests = {
  /** What each solve counted (`solveValue`), oldest first: the list these are the bests of. */
  values: readonly number[];
  /** The best single; DNF when there is none. */
  single: number;
  /** The best window of each measure, by its name ("ao5"); DNF when every one is, null with too few solves. */
  windows: ReadonlyMap<string, number | null>;
};

/** The lower of two bests, either of which may not be there yet. */
function lower(first: number | null, second: number | null): number | null {
  if (first === null) return second;
  if (second === null) return first;
  return Math.min(first, second);
}

/** Whether `values` begins with exactly `start`. */
function startsWith(values: readonly number[], start: readonly number[]): boolean {
  if (start.length > values.length) return false;
  for (let index = 0; index < start.length; index++) {
    if (values[index] !== start[index]) return false;
  }
  return true;
}

/**
 * The bests of these solves. Given the bests of an earlier list that these
 * only add to (`known`), it looks only at the windows that end on what was
 * added; anything else (a solve deleted, a penalty changed) is found again.
 */
export function bestsOf(
  solves: readonly TimedSolve[],
  measures: readonly Measure[],
  known: Bests | null = null,
): Bests {
  const values = solves.map(solveValue);
  const kept = known && startsWith(values, known.values) ? known : null;
  const from = kept ? kept.values.length : 0;

  let single = kept ? kept.single : DNF;
  for (let index = from; index < values.length; index++) single = Math.min(single, values[index]!);

  const windows = new Map<string, number | null>();
  for (const measure of measures) {
    const name = measureName(measure);
    const before = kept?.windows.get(name);
    // A measure the known bests don't have is looked for from the start.
    const start = before === undefined ? 0 : from;
    let found: number | null = null;
    if (start < values.length) {
      // The windows that end on solve `start` or later begin `size - 1` before it.
      const first = Math.max(0, start - measure.size + 1);
      found = bestOf(first === 0 ? solves : solves.slice(first), measure)?.value ?? null;
    }
    windows.set(name, lower(before ?? null, found));
  }
  return { values, single, windows };
}

/**
 * The bests the last solve set, single first. Only a best that beats an
 * earlier one counts: a session's first time (or first ao5) is not news.
 * `before` are the bests of every solve but the last, with the same measures;
 * without them they are found here.
 */
export function newRecords(
  solves: readonly TimedSolve[],
  measures: readonly Measure[],
  before: Bests = bestsOf(solves.slice(0, -1), measures),
): NewRecord[] {
  const last = solves[solves.length - 1];
  if (!last) return [];
  const records: NewRecord[] = [];

  const single = solveValue(last);
  if (single < before.single && before.single !== DNF) {
    records.push({ name: 'single', value: single });
  }

  for (const measure of measures) {
    const name = measureName(measure);
    const value = currentOf(solves, measure);
    const best = before.windows.get(name) ?? null;
    if (value === null || best === null || best === DNF) continue;
    if (value < best) records.push({ name, value });
  }
  return records;
}
