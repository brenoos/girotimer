import { handsFacelets, toHands } from '../cube/moves';
import { scrambledBefore } from '../cube/scrambled';
import {
  applied,
  parseMoves,
  SOLVED,
  turned,
  type Face,
  type Facelets,
  type Move,
} from '../cube/state';
import type { SolveMoves, Step } from '../cube/types';

/** A step of the solve, and the moments it begins and ends. */
export type ReplayStep = Step & { start: number; end: number };

/** A solve to be watched, held with the cross at the bottom (white up, without one). */
export type Replay = {
  cross: Face | null;
  /** The turns, as the hands make them. */
  moves: readonly Move[];
  /** When each was made, in milliseconds since the first; never past `duration`. */
  times: readonly number[];
  duration: number;
  /**
   * Turns counted as a person counts them: what its steps add up to, so a turn
   * that ends one and goes on in the next counts in both.
   */
  turns: number;
  /** Empty when it wasn't CFOP or wasn't finished. */
  steps: readonly ReplayStep[];
  /** The cube with that many turns made. */
  stateAt: (made: number) => Facelets;
};

/**
 * Where the replay is. The number of turns made can't be told from the moment
 * alone: the first turn is made at 0, and so are those of a cube that lost the time.
 */
export type Position = { moment: number; made: number };

export const START: Position = { moment: 0, made: 0 };

/**
 * The replay of a solve; null when there is nothing to show: no turns, or a
 * scramble that can't be read for a solve that didn't end solved.
 */
export function replayOf(solve: SolveMoves, scramble: string): Replay | null {
  const { analysis } = solve;
  const { cross, duration } = analysis;
  const turns = solve.moves.map(({ move }) => move);
  if (turns.length === 0) return null;

  const setup = parseMoves(scramble);
  if (analysis.steps.length === 0 && setup === null) return null;
  const scrambled =
    analysis.steps.length > 0 ? scrambledBefore(turns, scramble) : applied(SOLVED, setup!);

  // The same rule by which the analysis cleans the times, so both tell the same story.
  const last = solve.moves.length - 1;
  const times = solve.moves.map(({ at }, index) =>
    index === last ? duration : Math.min(at, duration),
  );

  let end = 0;
  const steps = analysis.steps.map((step): ReplayStep => {
    const start = end;
    end += step.recognition + step.execution;
    return { ...step, start, end };
  });

  const moves = cross === null ? turns : toHands(turns, cross);
  // Found when they are asked for, and kept: dragging goes back and forth.
  const states = [cross === null ? scrambled : handsFacelets(scrambled, cross)];
  const stateAt = (made: number) => {
    const wanted = Math.max(0, Math.min(moves.length, made));
    for (let index = states.length; index <= wanted; index++) {
      states.push(turned(states[index - 1]!, moves[index - 1]!));
    }
    return states[wanted]!;
  };

  const turnsCounted =
    steps.length > 0 ? steps.reduce((sum, step) => sum + step.turns, 0) : analysis.turns;
  return { cross, moves, times, duration, turns: turnsCounted, steps, stateAt };
}

/** The position at a moment. At 0 no turn was made yet: the scramble can be seen. */
export function positionAt({ times, duration }: Replay, moment: number): Position {
  const within = Math.max(0, Math.min(duration, moment));
  if (within <= 0) return START;
  let low = 0;
  let high = times.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle]! <= within) low = middle + 1;
    else high = middle;
  }
  return { moment: within, made: low };
}

/** The position just after that many turns. */
export function positionOf({ times }: Replay, made: number): Position {
  const within = Math.max(0, Math.min(times.length, made));
  return { moment: within === 0 ? 0 : times[within - 1]!, made: within };
}

export const endOf = (replay: Replay): Position => positionOf(replay, replay.times.length);

/** Where a step begins: the cube as the step before left it. */
export const positionOfStep = ({ start, from }: ReplayStep): Position => ({
  moment: start,
  made: from,
});

export const isSkipped = ({ from, to }: Pick<Step, 'from' | 'to'>) => from === to;

/** The step under way with that many turns made; the last one that has turns, at the end. */
export function stepAt({ steps }: Replay, made: number): ReplayStep | null {
  return steps.find((step) => made < step.to) ?? steps.findLast((step) => !isSkipped(step)) ?? null;
}

/** With more turns than these in one frame, the cube just shows where it is. */
const MOST_TOGETHER = 3;

/**
 * The turns the drawing makes to go from one position to another, by their
 * indexes: one step forward is turned, and so are the few that come together
 * while it plays. Null when the cube has to be shown at once.
 */
export function turnsBetween(from: number, to: number, playing: boolean): number[] | null {
  const count = to - from;
  if (count < 0 || count > (playing ? MOST_TOGETHER : 1)) return null;
  return Array.from({ length: count }, (_, index) => from + index);
}
