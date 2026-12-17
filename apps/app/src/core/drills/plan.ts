import type { Random } from '../cube/solver/cubies';
import { randomBelow } from '../cube/solver/cubies';

/** What is trained, in its order: each case once, or one thing until the person ends it. */
export type Plan = { cases: readonly (string | null)[]; endless: boolean };

/** Something made in this training. */
export type RunResult = {
  /** Its number in the training, to find it. */
  key: number;
  /** Where in the plan it was. */
  place: number;
  case: string | null;
  timeMs: number;
  /** Faster than every other time of it. */
  best: boolean;
};

export type Run = {
  plan: Plan;
  /** Where in the plan the next try is; null when there's none. */
  place: number | null;
  /** Oldest first. */
  results: readonly RunResult[];
  /** How many tries there were, deleted ones too. */
  tries: number;
};

/** The cases in any order, all equally likely. */
export function shuffled<Item>(items: readonly Item[], random: Random): Item[] {
  const result = [...items];
  for (let last = result.length - 1; last > 0; last--) {
    const chosen = randomBelow(random, last + 1);
    const item = result[last]!;
    result[last] = result[chosen]!;
    result[chosen] = item;
  }
  return result;
}

export function beginRun(plan: Plan): Run {
  return { plan, place: plan.cases.length > 0 ? 0 : null, results: [], tries: 0 };
}

/** The case at a place of the plan. */
export function caseAt({ cases, endless }: Plan, place: number): string | null {
  return cases[endless ? 0 : place] ?? null;
}

/** Where the plan goes after a place. */
export function placeAfter({ cases, endless }: Plan, place: number): number | null {
  return endless || place + 1 < cases.length ? place + 1 : null;
}

export function addResult(run: Run, result: Pick<RunResult, 'timeMs' | 'best'>): Run {
  const { plan, place, results, tries } = run;
  if (place === null) return run;
  return {
    plan,
    place: placeAfter(plan, place),
    results: [...results, { ...result, key: tries, place, case: caseAt(plan, place) }],
    tries: tries + 1,
  };
}

/** The same one again; what comes after it doesn't change. */
export function repeatLast(run: Run): Run {
  const last = run.results[run.results.length - 1];
  return last ? { ...run, place: last.place, tries: run.tries + 1 } : run;
}

/** The last one was deleted: it isn't part of the training. The plan goes on. */
export function removeResult(run: Run, key: number): Run {
  return { ...run, results: run.results.filter((result) => result.key !== key) };
}

export function restoreResult(run: Run, result: RunResult): Run {
  const others = run.results.filter(({ key }) => key !== result.key);
  const results = [...others, result].sort((first, second) => first.key - second.key);
  return { ...run, results };
}

/**
 * "5 of 8": of the one to come, whose scramble is on the screen (the result
 * just made says its own case), or of the last one at the end. Null when it
 * has no end.
 */
export function progressOf({
  plan,
  place,
  results,
}: Run): { number: number; count: number } | null {
  if (plan.endless) return null;
  const shown = place ?? results[results.length - 1]?.place ?? null;
  return shown === null ? null : { number: shown + 1, count: plan.cases.length };
}

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** What this training says until now; null without results. */
export function figuresOf({ results }: Run): { mean: number; best: number } | null {
  if (results.length === 0) return null;
  const times = results.map(({ timeMs }) => timeMs);
  return { mean: mean(times), best: Math.min(...times) };
}

export type SummaryRow = {
  case: string;
  before: number | null;
  now: number;
  /** How many times `now` is the mean of. */
  count: number;
  better: boolean;
};

/**
 * What changed: for each case, the mean before this training and the mean in it.
 * The slowest before come first, and those that weren't known after them. `mean`
 * is of the cases, each counted once. Null without results.
 */
export function summaryOf(
  { results }: Run,
  before: (name: string) => number | null,
): { mean: number; rows: SummaryRow[] } | null {
  const times = new Map<string, number[]>();
  for (const { case: name, timeMs } of results) {
    if (name !== null) times.set(name, [...(times.get(name) ?? []), timeMs]);
  }
  if (times.size === 0) return null;
  const rows = [...times].map(([name, values]): SummaryRow => {
    const was = before(name);
    const is = mean(values);
    return {
      case: name,
      before: was,
      now: is,
      count: values.length,
      better: was !== null && is < was,
    };
  });
  return {
    mean: mean(rows.map(({ now }) => now)),
    rows: rows.sort(
      (first, second) => (second.before ?? -1) - (first.before ?? -1) || second.now - first.now,
    ),
  };
}
