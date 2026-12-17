import { stagePercentages } from '../cube/bar';
import { readMovesJson } from '../cube/moves';
import {
  isNothing,
  STAGES,
  STEP_IDS,
  stageOf,
  type Analysis,
  type Stage,
  type Step,
  type StepId,
} from '../cube/types';
import type { Penalty } from '../format/time';

/*
 * What a session's solves with a smart cube say, stage by stage. The rules:
 *
 * - Only solves read as CFOP count, and a DNF doesn't: its stages aren't a
 *   result. The time of a +2 is its turns' time, without the two seconds, which
 *   no stage took. So the four stages always add up to the total.
 * - A stage is skipped when none of its steps had anything to do. A PLL that was
 *   only the last turn of the last layer had nothing either (it has no case), and
 *   neither did a cross of one turn: the first turn starts the time, so it took
 *   none. The time of a skipped stage is real (0, or that last turn's) and counts
 *   in every mean, so they add up; but it isn't a best, it isn't part of the
 *   spread (which is of the times the stage was made) and it leaves a gap in the
 *   line.
 * - Cases are the ones that were recognized: a skip is none of them.
 */

/** How many solves the moving mean of a stage takes. */
export const MEAN_SIZE = 12;
/** A case met fewer times than this doesn't lead the slowest. */
export const ENOUGH_TIMES = 3;

export const RANGES = [12, 50, 'all'] as const;
/** How many of the last solves are looked at. */
export type Range = (typeof RANGES)[number];

type StepTime = Pick<Step, 'recognition' | 'execution'>;

/** What is kept of a solve: no turns, so thousands of them take little room. */
export type StagedSolve = {
  /** In the order of `STEP_IDS`. */
  steps: readonly StepTime[];
  /** Milliseconds of each stage, 0 if it was skipped (or the last turn's). */
  times: Readonly<Record<Stage, number>>;
  skipped: Readonly<Record<Stage, boolean>>;
  turns: number;
  /** Milliseconds from the first turn to the last: what the stages add up to. */
  duration: number;
  /** The case of the last layer's orientation and permutation, if recognized. */
  cases: Readonly<Record<'oll' | 'pll', string | null>>;
};

const timeOf = ({ recognition, execution }: StepTime) => recognition + execution;

/** A solve by its stages; null when it wasn't read as CFOP. */
export function stagedSolve({ steps, duration }: Analysis): StagedSolve | null {
  if (steps.length !== STEP_IDS.length) return null;
  const times = { cross: 0, f2l: 0, oll: 0, pll: 0 };
  const skipped = { cross: true, f2l: true, oll: true, pll: true };
  for (const step of steps) {
    const stage = stageOf(step.id);
    times[stage] += timeOf(step);
    if (!isNothing(step)) skipped[stage] = false;
  }
  return {
    steps: steps.map(({ recognition, execution }) => ({ recognition, execution })),
    times,
    skipped,
    // What its steps add up to, as a solve's own screen counts them.
    turns: steps.reduce((sum, step) => sum + step.turns, 0),
    duration,
    cases: { oll: steps[5]!.case, pll: steps[6]!.case },
  };
}

/** A stored solve by its stages; null when it has none, or is a DNF. */
export function readStagedSolve(solve: {
  movesJson: string | null;
  penalty: Penalty;
  scramble?: string | null;
}): StagedSolve | null {
  if (solve.penalty === 'dnf') return null;
  const moves = readMovesJson(solve.movesJson, solve.scramble);
  return moves && stagedSolve(moves.analysis);
}

/** The last solves (oldest first) that a range takes. */
export function solvesIn(solves: readonly StagedSolve[], range: Range): readonly StagedSolve[] {
  return range === 'all' ? solves : solves.slice(-range);
}

/** How many of the last solves are needed to show a range, the moving mean at its start included. */
export function solvesNeeded(range: Range): number {
  return range === 'all' ? Infinity : range + MEAN_SIZE - 1;
}

/** How the times of a stage spread: a tenth of them is under `low`, half of them under `median`… */
export type Spread = { low: number; lower: number; median: number; upper: number; high: number };

/** By nearest rank, as `quantile` in `series.ts`: always a time that happened. */
function spreadOf(times: Float64Array): Spread | null {
  if (times.length === 0) return null;
  const sorted = times.sort();
  const at = (share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)]!;
  return { low: at(0.1), lower: at(0.25), median: at(0.5), upper: at(0.75), high: at(0.9) };
}

export type StageSummary = {
  stage: Stage;
  /** Of every solve, skips included. */
  mean: number;
  /** Whole; the four add up to 100. */
  percentage: number;
  /** Null when it was skipped every time. */
  best: number | null;
  spread: Spread | null;
};

export type StepSummary = { step: StepId; recognition: number; execution: number };

export type Summary = {
  count: number;
  /** Mean time of the turns: what the stages' means add up to. */
  mean: number;
  stages: StageSummary[];
  /** Means of the seven steps, which add up to their stages'. */
  steps: StepSummary[];
  /** Mean time looking in a solve, and its whole percentage of the solve. */
  pauses: number;
  pausePercentage: number;
  /** The step with the longest mean pause; null when there are none. */
  longestPause: StepId | null;
  turns: number;
  /** Mean of each solve's own turns per second. */
  turnsPerSecond: number;
};

function summaryOfStage(solves: readonly StagedSolve[], stage: Stage): StageSummary {
  let sum = 0;
  let best: number | null = null;
  let made = 0;
  const times = new Float64Array(solves.length);
  for (const solve of solves) {
    const time = solve.times[stage];
    sum += time;
    if (solve.skipped[stage]) continue;
    times[made++] = time;
    if (best === null || time < best) best = time;
  }
  const spread = spreadOf(times.subarray(0, made));
  return { stage, mean: sum / solves.length, percentage: 0, best, spread };
}

function summaryOfSteps(solves: readonly StagedSolve[]): StepSummary[] {
  return STEP_IDS.map((step, index) => {
    let recognition = 0;
    let execution = 0;
    for (const { steps } of solves) {
      recognition += steps[index]!.recognition;
      execution += steps[index]!.execution;
    }
    return {
      step,
      recognition: recognition / solves.length,
      execution: execution / solves.length,
    };
  });
}

/** What these solves say; null without any. */
export function summarize(solves: readonly StagedSolve[]): Summary | null {
  const count = solves.length;
  if (count === 0) return null;
  let duration = 0;
  let turns = 0;
  let speeds = 0;
  for (const solve of solves) {
    duration += solve.duration;
    turns += solve.turns;
    speeds += solve.duration > 0 ? solve.turns / (solve.duration / 1000) : 0;
  }
  const stages = STAGES.map((stage) => summaryOfStage(solves, stage));
  const [cross, f2l, oll, pll] = stages.map(({ mean }) => mean);
  const percentages = stagePercentages({ cross: cross!, f2l: f2l!, oll: oll!, pll: pll! });
  const steps = summaryOfSteps(solves);
  const pauses = steps.reduce((sum, { recognition }) => sum + recognition, 0);
  const longest = steps.reduce((first, second) =>
    second.recognition > first.recognition ? second : first,
  );
  return {
    count,
    mean: duration / count,
    stages: stages.map((summary) => ({ ...summary, percentage: percentages[summary.stage] })),
    steps,
    pauses,
    pausePercentage: duration > 0 ? Math.round((pauses * count * 100) / duration) : 0,
    longestPause: longest.recognition > 0 ? longest.step : null,
    turns: turns / count,
    turnsPerSecond: speeds / count,
  };
}

export type Evolution = {
  /** The stage's time in each solve of the range, oldest first; null where it was skipped. */
  values: (number | null)[];
  /** Mean of the last `MEAN_SIZE` up to each; null until there are that many. */
  means: (number | null)[];
  /** The number of the first one, counting the session's from 1. */
  first: number;
};

/** One stage, solve by solve. The mean takes solves from before the range. */
export function evolutionOf(solves: readonly StagedSolve[], stage: Stage, range: Range): Evolution {
  const start = range === 'all' ? 0 : Math.max(0, solves.length - range);
  const from = Math.max(0, start - MEAN_SIZE + 1);
  const values: (number | null)[] = [];
  const means: (number | null)[] = [];
  // Whole milliseconds, so the running sum stays exact.
  let sum = 0;
  for (let index = from; index < solves.length; index++) {
    const { times, skipped } = solves[index]!;
    sum += times[stage];
    if (index - from >= MEAN_SIZE) sum -= solves[index - MEAN_SIZE]!.times[stage];
    if (index < start) continue;
    values.push(skipped[stage] ? null : times[stage]);
    means.push(index + 1 < MEAN_SIZE ? null : sum / MEAN_SIZE);
  }
  return { values, means, first: start + 1 };
}

export type CaseSummary = { name: string; count: number; mean: number };

/**
 * The slowest cases of the last layer, by mean time (looking and turning), the
 * slowest first. One met fewer than `ENOUGH_TIMES` times may have been just a bad
 * moment, so those come after all the others.
 */
export function slowestCases(solves: readonly StagedSolve[], most: number): CaseSummary[] {
  const found = new Map<string, { count: number; sum: number }>();
  for (const { cases, times } of solves) {
    for (const stage of ['oll', 'pll'] as const) {
      const name = cases[stage];
      if (name === null) continue;
      const entry = found.get(name) ?? { count: 0, sum: 0 };
      entry.count++;
      entry.sum += times[stage];
      found.set(name, entry);
    }
  }
  const few = ({ count }: CaseSummary) => (count < ENOUGH_TIMES ? 1 : 0);
  return [...found]
    .map(([name, { count, sum }]): CaseSummary => ({ name, count, mean: sum / count }))
    .sort((first, second) => few(first) - few(second) || second.mean - first.mean)
    .slice(0, most);
}
