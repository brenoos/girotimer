import { STAGES, stageOf, type Stage, type Step, type StepId } from './types';

/** A thin line is time looking; a block is time turning. */
export type BarMark = {
  step: StepId;
  stage: Stage;
  kind: 'recognition' | 'execution';
  x: number;
  width: number;
  /** Milliseconds into the solve where it begins and ends. */
  from: number;
  to: number;
};

export type BarStage = {
  stage: Stage;
  /** Where its label goes, moved right if the one before would touch it. */
  x: number;
  /** Where it begins, for a label that has to point at it. */
  start: number;
  time: number;
};

export type Bar = { marks: BarMark[]; stages: BarStage[]; duration: number; width: number };

/** Between stages the gap is wider than between the pairs of one. */
const STAGE_GAP = 8;
const PAIR_GAP = 3;
const INNER_GAP = 2;
/** A block no one could see would make a turn look like it wasn't there. */
const MINIMUM_WIDTH = 1;

/**
 * The steps of a solve in one line, in proportion to their time. Steps that
 * were skipped take no room. `labelWidth` is how wide each stage's label is.
 */
export function layoutBar(
  steps: readonly Pick<Step, 'id' | 'recognition' | 'execution'>[],
  width: number,
  labelWidth: (stage: Stage, time: number) => number = () => 0,
): Bar {
  const shown = steps.filter((step) => step.recognition + step.execution > 0);
  const duration = shown.reduce((sum, step) => sum + step.recognition + step.execution, 0);
  const gapAfter = (index: number) => {
    const next = shown[index + 1];
    if (!next) return 0;
    return stageOf(shown[index]!.id) === stageOf(next.id) ? PAIR_GAP : STAGE_GAP;
  };
  const gaps = shown.reduce(
    (sum, step, index) =>
      sum + gapAfter(index) + (step.recognition > 0 && step.execution > 0 ? INNER_GAP : 0),
    0,
  );
  const perMs = duration > 0 ? Math.max(0, width - gaps) / duration : 0;

  const marks: BarMark[] = [];
  const stages: BarStage[] = [];
  let x = 0;
  let at = 0;
  shown.forEach((step, index) => {
    const stage = stageOf(step.id);
    const start = x;
    const parts = [
      ['recognition', step.recognition],
      ['execution', step.execution],
    ] as const;
    let drawn = 0;
    for (const [kind, time] of parts) {
      if (time <= 0) continue;
      if (drawn > 0) x += INNER_GAP;
      const markWidth = Math.max(MINIMUM_WIDTH, time * perMs);
      marks.push({ step: step.id, stage, kind, x, width: markWidth, from: at, to: at + time });
      x += markWidth;
      at += time;
      drawn++;
    }
    const current = stages[stages.length - 1];
    const time = step.recognition + step.execution;
    if (current?.stage === stage) current.time += time;
    else stages.push({ stage, x: start, start, time });
    x += gapAfter(index);
  });

  let free = 0;
  for (const stage of stages) {
    stage.x = Math.max(stage.x, free);
    free = stage.x + labelWidth(stage.stage, stage.time);
  }
  // Labels pushed past the end come back, the last one first.
  let limit = width;
  for (let index = stages.length - 1; index >= 0; index--) {
    const stage = stages[index]!;
    const room = labelWidth(stage.stage, stage.time);
    if (room > 0 && stage.x + room > limit) stage.x = Math.max(0, limit - room);
    if (room > 0) limit = stage.x;
  }
  return { marks, stages, duration, width };
}

/** Where a moment of the solve is on the bar. */
export function barPosition(bar: Bar, at: number): number {
  const first = bar.marks[0];
  if (!first || at <= 0) return first?.x ?? 0;
  for (const mark of bar.marks) {
    if (at <= mark.to) {
      const share = Math.max(0, at - mark.from) / (mark.to - mark.from);
      return mark.x + share * mark.width;
    }
  }
  const last = bar.marks[bar.marks.length - 1]!;
  return last.x + last.width;
}

/** The moment of the solve at a place on the bar; gaps belong to what comes after them. */
export function barMoment(bar: Bar, x: number): number {
  for (const mark of bar.marks) {
    if (x < mark.x) return mark.from;
    if (x <= mark.x + mark.width) {
      return Math.round(mark.from + ((x - mark.x) / mark.width) * (mark.to - mark.from));
    }
  }
  return bar.duration;
}

/** Whole percentages of the four stages, which add up to 100 (0 when there is no time). */
export function stagePercentages(times: Record<Stage, number>): Record<Stage, number> {
  const total = STAGES.reduce((sum, stage) => sum + times[stage], 0);
  const exact = STAGES.map((stage) => (total > 0 ? (times[stage] / total) * 100 : 0));
  const whole = exact.map(Math.floor);
  const left = total > 0 ? 100 - whole.reduce((sum, value) => sum + value, 0) : 0;
  [...STAGES.keys()]
    .sort((first, second) => exact[second]! - whole[second]! - (exact[first]! - whole[first]!))
    .slice(0, left)
    .forEach((index) => whole[index]!++);
  return Object.fromEntries(STAGES.map((stage, index) => [stage, whole[index]!])) as Record<
    Stage,
    number
  >;
}
