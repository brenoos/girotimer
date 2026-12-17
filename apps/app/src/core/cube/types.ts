import type { Face, Move } from './state';

/** The four stages of a CFOP solve, and their steps. */
export type Stage = 'cross' | 'f2l' | 'oll' | 'pll';
export type StepId = 'cross' | 'pair1' | 'pair2' | 'pair3' | 'pair4' | 'oll' | 'pll';

export const STAGES: readonly Stage[] = ['cross', 'f2l', 'oll', 'pll'];
export const STEP_IDS: readonly StepId[] = [
  'cross',
  'pair1',
  'pair2',
  'pair3',
  'pair4',
  'oll',
  'pll',
];

export function stageOf(step: StepId): Stage {
  return step === 'cross' || step === 'oll' || step === 'pll' ? step : 'f2l';
}

/** A turn as it was made, in milliseconds since the first one (which starts the time). */
export type TimedMove = { move: Move; at: number };

export type Step = {
  id: StepId;
  /** Milliseconds looking, before its first turn. 0 for the cross: the first turn starts the time. */
  recognition: number;
  /** Milliseconds from its first turn to the last one. */
  execution: number;
  /** The step's moves are `moves.slice(from, to)` of the solve's. Empty when it was skipped. */
  from: number;
  to: number;
  /** Turns in it, counting a half turn made as two quarters once. */
  turns: number;
  /** "F2L 9", "OLL 33", "PLL Aa"; null when it isn't in the tables or was skipped. */
  case: string | null;
};

/**
 * Whether a step had nothing to do, or nothing that takes time: no turns, a
 * cross of a single one (which starts the time), or a PLL without a case, which
 * is only the last turn of the last layer. Such a step is never a best.
 */
export function isNothing(step: Step): boolean {
  if (step.id === 'cross') return step.recognition + step.execution === 0;
  return step.from === step.to || (step.id === 'pll' && step.case === null);
}

/** What a solve was made of. Recognition and execution of its steps add up to its time. */
export type Analysis = {
  /** Grows when the rules change, so a stored one is known to be old. */
  version: number;
  /** The face the cross was made on, with white up and green in front; null if it wasn't CFOP. */
  cross: Face | null;
  /** The seven steps in order; empty if it wasn't CFOP or wasn't finished. */
  steps: Step[];
  /** Turns in the whole solve, half turns counted once. */
  turns: number;
  /** Milliseconds from the first turn to the last. */
  duration: number;
};

/** What `solves.moves_json` holds: the turns of a solve made with a smart cube. */
export type SolveMoves = {
  version: 1;
  device: CubeBrand;
  moves: TimedMove[];
  analysis: Analysis;
};

export type CubeBrand = 'gan' | 'qiyi';
