import { stagePercentages } from '../cube/bar';
import { readMovesJson } from '../cube/moves';
import {
  isNothing,
  STAGES,
  stageOf,
  STEP_IDS,
  type SolveMoves,
  type Stage,
  type Step,
  type StepId,
} from '../cube/types';
import { formatDuration, type Precision } from '../format/time';

/** A row of the table: a stage, or one of the pairs. */
export type Part = Stage | StepId;

export const PARTS: readonly Part[] = [
  'cross',
  'f2l',
  'pair1',
  'pair2',
  'pair3',
  'pair4',
  'oll',
  'pll',
];

/** The averages are of the session's last solves that have steps: this many, at the most. */
export const COMPARED = 50;
/** With fewer, an average says little and none is shown. */
export const FEWEST = 5;

export type StoredSolve = { movesJson: string | null; scramble: string };
type Read = (movesJson: string | null, scramble: string) => SolveMoves | null;

/**
 * The steps of the newest solves that have them, given the newest first. Nothing
 * is read past the last one needed.
 */
export function newestSteps(
  solves: Iterable<StoredSolve>,
  most = COMPARED,
  read: Read = readMovesJson,
): (readonly Step[])[] {
  const found: (readonly Step[])[] = [];
  if (most <= 0) return found;
  for (const { movesJson, scramble } of solves) {
    const steps = read(movesJson, scramble)?.analysis.steps ?? [];
    if (steps.length === 0) continue;
    found.push(steps);
    if (found.length === most) break;
  }
  return found;
}

const partsOf = (steps: readonly Step[], part: Part) =>
  steps.filter(({ id }) => id === part || stageOf(id) === part);

/** How long a part took; null when it was skipped. The first two layers are skipped with all their pairs. */
export function timeOf(steps: readonly Step[], part: Part): number | null {
  const own = partsOf(steps, part);
  if (own.every(isNothing)) return null;
  return own.reduce((sum, { recognition, execution }) => sum + recognition + execution, 0);
}

/**
 * The average of each part, by the solves in which it wasn't skipped: a skip
 * isn't a fast OLL. Null with fewer than `FEWEST` of them.
 */
export function averagesOf(solves: readonly (readonly Step[])[]): Record<Part, number | null> {
  const averageOf = (part: Part) => {
    const times = solves.map((steps) => timeOf(steps, part)).filter((time) => time !== null);
    if (times.length < FEWEST) return null;
    return times.reduce((sum, time) => sum + time, 0) / times.length;
  };
  return Object.fromEntries(PARTS.map((part) => [part, averageOf(part)])) as Record<
    Part,
    number | null
  >;
}

/** "+0.39", "−0.30", "0.00"; a dash when there is nothing to compare. */
export function differenceText(
  time: number | null,
  average: number | null,
  precision: Precision,
): string {
  if (time === null || average === null) return '–';
  // Both as they are shown: a time is cut, an average rounded.
  const unit = precision === 3 ? 1 : 10;
  const difference = (Math.floor(time / unit) - Math.round(average / unit)) * unit;
  const sign = difference > 0 ? '+' : difference < 0 ? '−' : '';
  return sign + formatDuration(Math.abs(difference), precision);
}

/** The best time of each stage in a session, and how many solves there were to choose from. */
export type StageBests = Record<Stage, number | null> & { count: number };

/** The stages of this solve no other in the session beat. With one solve, there are none. */
export function bestStages(steps: readonly Step[], bests: StageBests): Stage[] {
  if (bests.count < 2) return [];
  return STAGES.filter((stage) => {
    const time = timeOf(steps, stage);
    const best = bests[stage];
    return time !== null && best !== null && time <= best;
  });
}

/**
 * SQL for the session's bests, over `column` (what `toMovesJson` wrote). The
 * database reads each solve once and hands over five numbers: a session may
 * have thousands, and reading them here would stop the screen.
 */
export function stageBestsSql(column: string): Record<Stage | 'count', string> {
  // What isn't JSON would be an error, not nothing.
  const stored = `CASE WHEN json_valid(${column}) THEN ${column} END`;
  // The steps come after the analysis' version, cross, turns and duration.
  const field = (step: StepId, index: number) =>
    `coalesce(json_extract(${stored}, '$.analysis[${4 + STEP_IDS.indexOf(step)}][${index}]'), 0)`;
  const bestOf = (stage: Stage) => {
    const own = STEP_IDS.filter((step) => stageOf(step) === stage);
    const time = own.map((step) => `${field(step, 0)} + ${field(step, 1)}`).join(' + ');
    // The same steps as `isNothing` leaves out: a PLL without a case has no name after its turns.
    const made =
      stage === 'cross'
        ? `(${time}) > 0`
        : stage === 'pll'
          ? `${field('pll', 2)} > 0 and ${field('pll', 4)} <> 0`
          : own.map((step) => `${field(step, 2)} > 0`).join(' or ');
    return `min(case when ${made} then ${time} end)`;
  };
  return {
    cross: bestOf('cross'),
    f2l: bestOf('f2l'),
    oll: bestOf('oll'),
    pll: bestOf('pll'),
    count: `count(json_extract(${stored}, '$.analysis[4]'))`,
  };
}

/** Whole percentages of the four stages; null for one that was skipped. */
export function sharesOf(steps: readonly Step[]): Record<Stage, number | null> {
  const times = Object.fromEntries(
    STAGES.map((stage) => [stage, timeOf(steps, stage) ?? 0]),
  ) as Record<Stage, number>;
  const percentages = stagePercentages(times);
  return Object.fromEntries(
    STAGES.map((stage) => [stage, timeOf(steps, stage) === null ? null : percentages[stage]]),
  ) as Record<Stage, number | null>;
}
