import { followScramble, type ScrambleProgress } from '../cube/follow';
import { analyze, countTurns } from '../cube/analysis';
import { lastTurnOf } from '../cube/scrambled';
import { applied, inverseOf, SOLVED, turned, type Facelets, type Move } from '../cube/state';
import { MOST_MOVES } from '../cube/moves';
import { timesOf } from '../cube/time';
import type { Analysis, CubeBrand, SolveMoves, TimedMove } from '../cube/types';
import type { Penalty } from '../format/time';
import type { CubeSignal } from './tracker';

/**
 * A solve followed on a smart cube, from the scramble to the last turn:
 *
 *   scrambling ──as the scramble says──▶ ready ──first turn──▶ solving ──solved──▶ scrambling…
 *
 * `unsolved` is a cube that can't be followed to the scramble from where it
 * is: it has to be solved first. Pure: it is told what the cube says and
 * answers with what there is to do.
 */
export type CubePhase = 'waiting' | 'unsolved' | 'scrambling' | 'ready' | 'solving';

type Turn = { move: Move; cubeMs: number | null; heardAt: number };

export type CubeState = {
  phase: CubePhase;
  scramble: readonly Move[];
  /** The cube as it is; null before it says. */
  facelets: Facelets | null;
  /** The scramble's turns made so far, wrong ones included. */
  made: readonly Move[];
  progress: ScrambleProgress;
  /** The solve's turns. */
  turns: readonly Turn[];
  /** Turns were lost on the way: the time is right, but what was done isn't known. */
  broken: boolean;
  /** When the first of `made` was heard: a turn there and back asks for another scramble. */
  firstAt: number;
  /** Started by hand, at this moment; null when the first turn starts the time. */
  startedAt: number | null;
};

export type CubeOptions = {
  /** The first turn starts the time; otherwise the hand does. */
  startOnTurn: boolean;
  /** Turning a face there and back, with nothing scrambled, asks for another scramble. */
  skipByTurning: boolean;
};

export type CubeResult = {
  ms: number;
  penalty: Penalty;
  /** The hand started the time, or stopped it: it is this device's to measure. */
  byHand: boolean;
  /** One turn was missing: what the +2 is for. */
  oneLeft: boolean;
  turns: TimedMove[];
  /** Whether `turns` are all the solve's. */
  complete: boolean;
};

export type CubeEffect =
  | { kind: 'ready' }
  /** It isn't scrambled any more, without a solve. */
  | { kind: 'unready' }
  | { kind: 'start' }
  | { kind: 'stop'; result: CubeResult }
  | { kind: 'skip' };

export type CubeStep = { state: CubeState; effects: CubeEffect[] };

/** There and back in no longer than this is a wish; slower, a mistake being mended. */
export const THERE_AND_BACK_MS = 1200;

const NONE: ScrambleProgress = { index: 0, half: false, undo: null, wrong: 0, done: false };

const EMPTY: CubeState = {
  phase: 'waiting',
  scramble: [],
  facelets: null,
  made: [],
  progress: NONE,
  turns: [],
  broken: false,
  firstAt: 0,
  startedAt: null,
};

/** The scramble's turns that lead to this cube; null when it isn't on the way. */
function wayTo(facelets: Facelets, scramble: readonly Move[]): Move[] | null {
  let cube = SOLVED;
  if (cube === facelets) return [];
  for (let index = 0; index < scramble.length; index++) {
    const move = scramble[index]!;
    const half = move.endsWith('2') ? turned(cube, move[0] as Move) : null;
    const otherHalf = move.endsWith('2') ? turned(cube, `${move[0]}'` as Move) : null;
    if (half === facelets) return [...scramble.slice(0, index), move[0] as Move];
    if (otherHalf === facelets) return [...scramble.slice(0, index), `${move[0]}'` as Move];
    cube = turned(cube, move);
    if (cube === facelets) return scramble.slice(0, index + 1);
  }
  return null;
}

/** Where a cube is, to begin with. */
function placed(facelets: Facelets | null, scramble: readonly Move[]): CubeState {
  const base: CubeState = { ...EMPTY, scramble, facelets };
  if (facelets === null || scramble.length === 0) return base;
  const made = wayTo(facelets, scramble);
  if (made === null) return { ...base, phase: 'unsolved' };
  const progress = followScramble(scramble, made);
  return { ...base, phase: progress.done ? 'ready' : 'scrambling', made, progress };
}

/** A new scramble, or a cube just connected. */
export function beginCube(facelets: Facelets | null, scramble: readonly Move[]): CubeStep {
  const state = placed(facelets, scramble);
  return { state, effects: state.phase === 'ready' ? [{ kind: 'ready' }] : [] };
}

/** One turn from solved. */
export const isOneTurnAway = (facelets: Facelets) => lastTurnOf(facelets) !== null;

function resultOf(state: CubeState, at: number, solved: boolean): CubeResult {
  const { turns, startedAt, facelets } = state;
  const times = timesOf(turns);
  const first = turns[0];
  const last = turns[turns.length - 1];
  const byTurns = times[times.length - 1] ?? 0;
  // Begun by hand, or stopped by it, the time is this device's; otherwise the cube's.
  const ms =
    startedAt !== null
      ? (solved && last ? last.heardAt : at) - startedAt
      : solved && !state.broken
        ? byTurns
        : first
          ? at - first.heardAt
          : 0;
  const oneLeft = !solved && facelets !== null && isOneTurnAway(facelets);
  return {
    ms: Math.max(0, Math.round(ms)),
    byHand: startedAt !== null || !solved,
    penalty: solved ? 'none' : oneLeft ? 'plus2' : 'dnf',
    oneLeft,
    turns: turns.map(({ move }, index) => ({ move, at: times[index]! })),
    complete: !state.broken,
  };
}

/** After a solve the cube waits for the next scramble: `beginCube` brings it. */
export const rested = (state: CubeState): CubeState => ({
  ...EMPTY,
  scramble: state.scramble,
  facelets: state.facelets,
  phase: 'waiting',
});

function scrambled(
  state: CubeState,
  facelets: Facelets,
  move: Move,
  heardAt: number,
  options: CubeOptions,
): CubeStep {
  const { scramble } = state;
  // However it got there.
  if (facelets === applied(SOLVED, scramble)) {
    const made = [...scramble];
    const progress = followScramble(scramble, made);
    return {
      state: { ...state, facelets, phase: 'ready', made, progress },
      effects: [{ kind: 'ready' }],
    };
  }
  const made = [...state.made, move];
  const firstAt = state.made.length === 0 ? heardAt : state.firstAt;
  if (facelets === SOLVED) {
    const thereAndBack =
      made.length === 2 &&
      made[1] === inverseOf(made[0]!) &&
      heardAt - firstAt <= THERE_AND_BACK_MS;
    return {
      state: { ...state, facelets, phase: 'scrambling', made: [], progress: NONE },
      effects: options.skipByTurning && thereAndBack ? [{ kind: 'skip' }] : [],
    };
  }
  const progress = followScramble(scramble, made);
  return { state: { ...state, facelets, made, progress, firstAt }, effects: [] };
}

/** What a signal of the cube, heard at this moment, leads to. */
export function cubeSignal(
  state: CubeState,
  signal: CubeSignal,
  options: CubeOptions,
  at: number,
): CubeStep {
  if (signal.kind === 'jump') {
    if (state.phase !== 'solving') {
      const next = placed(signal.facelets, state.scramble);
      const was = state.phase === 'ready';
      const is = next.phase === 'ready';
      return {
        state: next,
        effects: was === is ? [] : [{ kind: is ? 'ready' : 'unready' }],
      };
    }
    // Turns were lost for good in the middle of a solve.
    const broken = { ...state, facelets: signal.facelets, broken: true };
    if (signal.facelets !== SOLVED) return { state: broken, effects: [] };
    const result = resultOf(broken, at, true);
    return { state: rested(broken), effects: [{ kind: 'stop', result }] };
  }
  if (signal.kind !== 'move') return { state, effects: [] };

  const { move, cubeMs, heardAt, facelets } = signal;
  const turn: Turn = { move, cubeMs, heardAt };
  switch (state.phase) {
    case 'waiting':
      return { state: { ...state, facelets }, effects: [] };

    case 'unsolved': {
      const next = placed(facelets, state.scramble);
      return { state: next, effects: next.phase === 'ready' ? [{ kind: 'ready' }] : [] };
    }

    case 'scrambling':
      return scrambled(state, facelets, move, heardAt, options);

    case 'ready': {
      if (!options.startOnTurn) {
        // The hand hasn't started the time: the cube is just not scrambled any more.
        const next = scrambled({ ...state, phase: 'scrambling' }, facelets, move, heardAt, options);
        return next.state.phase === 'ready'
          ? next
          : { state: next.state, effects: [{ kind: 'unready' }, ...next.effects] };
      }
      const solving: CubeState = { ...state, phase: 'solving', facelets, turns: [turn] };
      if (facelets !== SOLVED) return { state: solving, effects: [{ kind: 'start' }] };
      // A scramble of one turn.
      const result = resultOf(solving, heardAt, true);
      return { state: rested(solving), effects: [{ kind: 'start' }, { kind: 'stop', result }] };
    }

    case 'solving': {
      const next: CubeState = { ...state, facelets, turns: [...state.turns, turn] };
      if (facelets !== SOLVED) return { state: next, effects: [] };
      const result = resultOf(next, heardAt, true);
      return { state: rested(next), effects: [{ kind: 'stop', result }] };
    }
  }
}

/** The hand started the time, with the cube scrambled. */
export function startByHand(state: CubeState, at: number): CubeState {
  return state.phase === 'ready' ? { ...state, phase: 'solving', startedAt: at } : state;
}

/** The hand stopped the time: the cube isn't solved, or it would have stopped it. */
export function stopByHand(state: CubeState, at: number): CubeStep {
  if (state.phase !== 'solving') return { state, effects: [] };
  return {
    state: rested(state),
    effects: [{ kind: 'stop', result: resultOf(state, at, state.facelets === SOLVED) }],
  };
}

/** The solve is given up, or the cube is gone: nothing is kept. */
export function dropCube(state: CubeState): CubeState {
  return placed(state.facelets, state.scramble);
}

/** With a turn missing (+2) it is read as if it had been made, in no time, and then left out. */
function analyzed(start: Facelets, turns: TimedMove[], missing: Move | null): Analysis {
  if (missing === null) return analyze(start, turns);
  const whole = analyze(start, [...turns, { move: missing, at: turns[turns.length - 1]!.at }]);
  const count = turns.length;
  return {
    ...whole,
    turns: countTurns(turns.map(({ move }) => move)),
    steps: whole.steps.map((step) => {
      const from = Math.min(step.from, count);
      const to = Math.min(step.to, count);
      const own = turns.slice(from, to).map(({ move }) => move);
      return { ...step, from, to, turns: countTurns(own) };
    }),
  };
}

/** What is stored with the solve; null when turns are missing, there are none or too many. */
export function solveMoves(
  scramble: readonly Move[],
  result: CubeResult,
  device: CubeBrand,
): SolveMoves | null {
  if (!result.complete || result.turns.length === 0) return null;
  if (result.turns.length > MOST_MOVES) return null;
  const { turns } = result;
  const start = applied(SOLVED, scramble);
  const missing = lastTurnOf(
    applied(
      start,
      turns.map(({ move }) => move),
    ),
  );
  return { version: 1, device, moves: turns, analysis: analyzed(start, turns, missing) };
}
