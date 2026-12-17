import { casesOf, type CaseKind } from '../cube/cases';
import { crossLength } from '../cube/solver/cross';
import { applied, parseMoves, SOLVED } from '../cube/state';
import { isNothing, type SolveMoves } from '../cube/types';
import type { DrillKind } from './types';

/** One time of something that can be trained: from a solve with a smart cube, or from training. */
export type Try = {
  kind: DrillKind;
  case: string | null;
  timeMs: number;
  /** Looking, before the first turn; null when it isn't known. */
  recognitionMs: number | null;
  turns: number | null;
  /** Only for the cross. */
  shortest: number | null;
  createdAt: number;
};

/**
 * What a solve says. Its cross's time has no looking in it. A step without a case
 * (skipped, or not recognized) says nothing of any.
 */
export function triesOf(
  { analysis }: SolveMoves,
  scramble: string | null,
  createdAt: number,
): Try[] {
  const { cross, steps } = analysis;
  if (cross === null) return [];
  const moves = parseMoves(scramble ?? '');
  return steps.flatMap((step): Try[] => {
    if (isNothing(step)) return [];
    const { recognition, execution, turns, case: name } = step;
    const timeMs = recognition + execution;
    if (step.id === 'cross') {
      const shortest = moves?.length ? crossLength(applied(SOLVED, moves), cross) : null;
      return [
        { kind: 'cross', case: null, timeMs, recognitionMs: null, turns, shortest, createdAt },
      ];
    }
    if (name === null) return [];
    const kind = step.id === 'oll' || step.id === 'pll' ? step.id : 'f2l';
    return [
      { kind, case: name, timeMs, recognitionMs: recognition, turns, shortest: null, createdAt },
    ];
  });
}

export type Statistics = {
  count: number;
  mean: number;
  best: number;
  /** Means of the times whose looking is known; null when none is. */
  recognition: number | null;
  execution: number | null;
  /** Every time, oldest first. */
  times: readonly number[];
  /** When the latest was made. */
  last: number;
};

/** Null without any. */
export function statisticsOf(tries: readonly Try[]): Statistics | null {
  if (tries.length === 0) return null;
  let sum = 0;
  let looking = 0;
  let turning = 0;
  let split = 0;
  let best = Infinity;
  const ordered = [...tries].sort((first, second) => first.createdAt - second.createdAt);
  for (const { timeMs, recognitionMs } of ordered) {
    sum += timeMs;
    best = Math.min(best, timeMs);
    if (recognitionMs === null) continue;
    looking += recognitionMs;
    turning += Math.max(0, timeMs - recognitionMs);
    split++;
  }
  return {
    count: tries.length,
    mean: sum / tries.length,
    best,
    recognition: split > 0 ? looking / split : null,
    execution: split > 0 ? turning / split : null,
    times: ordered.map(({ timeMs }) => timeMs),
    last: ordered[ordered.length - 1]!.createdAt,
  };
}

export type CaseEntry = { name: string; statistics: Statistics | null };

/** Every case of a kind with what is known of it, in the order of the tables. */
export function entriesOf(kind: CaseKind, tries: readonly Try[]): CaseEntry[] {
  const found = new Map<string, Try[]>();
  for (const one of tries) {
    if (one.case === null) continue;
    const list = found.get(one.case);
    if (list) list.push(one);
    else found.set(one.case, [one]);
  }
  return casesOf(kind).map(({ name }) => ({
    name,
    statistics: statisticsOf(found.get(name) ?? []),
  }));
}

/** How the cases of a kind are listed: in the order of the tables, the slowest or the latest first. */
export type CaseOrder = 'number' | 'slowest' | 'recent';
export const CASE_ORDERS: readonly CaseOrder[] = ['number', 'slowest', 'recent'];

/**
 * How cases are listed. `withSplit` when some time tells looking from turning
 * (made with a smart cube). Unless the person chose an order: with a smart cube
 * the slowest first, by hand in their own order. Those never met come last, in
 * the order of the tables.
 */
export function listedCases(
  entries: readonly CaseEntry[],
  chosen: CaseOrder | null = null,
): { withSplit: boolean; order: CaseOrder; entries: readonly CaseEntry[] } {
  const withSplit = entries.some(({ statistics }) => statistics?.recognition != null);
  const order = chosen ?? (withSplit ? 'slowest' : 'number');
  if (order === 'number') return { withSplit, order, entries };
  return {
    withSplit,
    order,
    entries: order === 'slowest' ? slowestFirst(entries) : latestFirst(entries),
  };
}

const slowestFirst = (entries: readonly CaseEntry[]) =>
  [...entries].sort(
    (first, second) => (second.statistics?.mean ?? -1) - (first.statistics?.mean ?? -1),
  );

const latestFirst = (entries: readonly CaseEntry[]) =>
  [...entries].sort(
    (first, second) => (second.statistics?.last ?? -1) - (first.statistics?.last ?? -1),
  );

/** The names of the cases never met, in the order of the tables. */
export function untrainedNames(entries: readonly CaseEntry[]): string[] {
  return entries.filter(({ statistics }) => statistics === null).map(({ name }) => name);
}

/** The names of the slowest cases that are known, the slowest first. */
export function slowestNames(entries: readonly CaseEntry[], most: number): string[] {
  return slowestFirst(entries)
    .filter(({ statistics }) => statistics !== null)
    .slice(0, most)
    .map(({ name }) => name);
}

export type CrossLengthRow = { shortest: number; count: number; turns: number; mean: number };

/**
 * The crosses. `turns` and `shortest` are of those made with a smart cube, whose
 * turns are known, and so are the rows, one for each length of the shortest way.
 */
export function crossFigures(tries: readonly Try[]): {
  mean: number;
  turns: number | null;
  shortest: number | null;
  rows: CrossLengthRow[];
} | null {
  const crosses = tries.filter(({ kind }) => kind === 'cross');
  if (crosses.length === 0) return null;
  const lengths = new Map<number, { count: number; turns: number; time: number }>();
  let sum = 0;
  let followed = 0;
  let turns = 0;
  let shortest = 0;
  for (const one of crosses) {
    sum += one.timeMs;
    if (one.turns === null || one.shortest === null) continue;
    followed++;
    turns += one.turns;
    shortest += one.shortest;
    const row = lengths.get(one.shortest) ?? { count: 0, turns: 0, time: 0 };
    row.count++;
    row.turns += one.turns;
    row.time += one.timeMs;
    lengths.set(one.shortest, row);
  }
  return {
    mean: sum / crosses.length,
    turns: followed > 0 ? turns / followed : null,
    shortest: followed > 0 ? shortest / followed : null,
    rows: [...lengths]
      .sort(([first], [second]) => first - second)
      .map(([length, row]) => ({
        shortest: length,
        count: row.count,
        turns: row.turns / row.count,
        mean: row.time / row.count,
      })),
  };
}
