import { countTurns } from '../cube/analysis';
import { followScramble, type ScrambleProgress } from '../cube/follow';
import type { Facelets, Move } from '../cube/state';
import { timesOf, type HeardMove } from '../cube/time';
import type { CubeSignal } from '../smartCube/tracker';
import { isDone, type CrossChoice } from './done';
import type { DrillKind } from './types';

/**
 * A try of something being trained, followed on a smart cube:
 *
 *   waiting ──a way there──▶ setting ──there──▶ ready ──first turn──▶ executing
 *      ▲                        │ lost            │                       │ done
 *      └────────────────────────┴─────────────────┘            done ◀─────┘
 *      └──────────────────────────any turn──────────────────────┘
 *
 * The case is set up from wherever the cube is: whoever calls it finds the way,
 * which can take a while, and then begins. Pure: it is told what the cube says
 * and answers with what there is to do.
 */
export type DrillPhase = 'waiting' | 'setting' | 'ready' | 'executing' | 'done';

export type DrillGoal = {
  kind: DrillKind;
  cross: CrossChoice;
  /** The cube to set up. */
  facelets: Facelets;
};

export type DrillState = {
  phase: DrillPhase;
  goal: DrillGoal | null;
  /** The cube as it is; null before it says. */
  facelets: Facelets | null;
  way: readonly Move[];
  /** The turns made on the way, wrong ones included. */
  made: readonly Move[];
  progress: ScrambleProgress;
  /** The turn that left it ready. */
  arrival: HeardMove | null;
  /** The turns of the try. */
  turns: readonly (HeardMove & { move: Move })[];
  /** Turns were lost on the way: how many it took isn't known. */
  broken: boolean;
  doneAt: number;
};

export type DrillResult = {
  /** Looking and turning; only turning for a cross, which can be looked at for as long as one wants. */
  timeMs: number;
  recognitionMs: number | null;
  turns: number | null;
};

export type DrillEffect =
  | { kind: 'ready' }
  | { kind: 'start' }
  | { kind: 'done'; result: DrillResult }
  /** After a result, a turn asks for the next one. */
  | { kind: 'next' }
  /** It isn't on the way any more, nor near it: another one is needed. */
  | { kind: 'lost' };

export type DrillStep = { state: DrillState; effects: DrillEffect[] };

/** Right after it is done, a turn more is the hand still stopping. */
export const REST_MS = 600;
/** With more wrong turns than this to undo, a new way is shorter. */
export const MOST_WRONG = 6;

const NONE: ScrambleProgress = { index: 0, half: false, undo: null, wrong: 0, done: false };

const EMPTY: DrillState = {
  phase: 'waiting',
  goal: null,
  facelets: null,
  way: [],
  made: [],
  progress: NONE,
  arrival: null,
  turns: [],
  broken: false,
  doneAt: 0,
};

/** Waiting for something to set up. */
export function restDrill(facelets: Facelets | null): DrillState {
  return { ...EMPTY, facelets };
}

const arrived = (state: DrillState, arrival: HeardMove): DrillStep => ({
  state: {
    ...state,
    phase: 'ready',
    arrival,
    progress: { ...NONE, index: state.way.length, done: true },
  },
  effects: [{ kind: 'ready' }],
});

/** A way from where the cube is to the goal. It may be there already. */
export function beginDrill(
  facelets: Facelets,
  goal: DrillGoal,
  way: readonly Move[],
  at: number,
): DrillStep {
  const state: DrillState = { ...EMPTY, phase: 'setting', goal, facelets, way };
  if (facelets === goal.facelets) return arrived(state, { cubeMs: null, heardAt: at });
  return { state, effects: [] };
}

/** The try is given up: nothing is kept, and it needs a way from where the cube is. */
export function giveUpDrill(state: DrillState): DrillState {
  return restDrill(state.facelets);
}

const lost = (state: DrillState): DrillStep => ({
  state: restDrill(state.facelets),
  effects: [{ kind: 'lost' }],
});

function resultOf({ goal, arrival, turns, broken }: DrillState, at: number): DrillResult {
  const times = timesOf(arrival === null ? turns : [arrival, ...turns]);
  const first = arrival === null ? 0 : (times[1] ?? 0);
  // The last turn may be one of those that never came.
  const start = arrival?.heardAt ?? turns[0]?.heardAt ?? at;
  const end = broken
    ? Math.max(times[times.length - 1] ?? 0, Math.round(at - start))
    : times[times.length - 1]!;
  const looked = turns.length > 0 ? first : null;
  return {
    timeMs: goal!.kind === 'cross' ? end - first : end,
    recognitionMs: goal!.kind === 'cross' ? null : looked,
    turns: broken ? null : countTurns(turns.map(({ move }) => move)),
  };
}

const finished = (state: DrillState, at: number): DrillStep => ({
  state: { ...state, phase: 'done', doneAt: at },
  effects: [{ kind: 'done', result: resultOf(state, at) }],
});

/** What a signal of the cube, heard at this moment, leads to. */
export function drillSignal(state: DrillState, signal: CubeSignal, at: number): DrillStep {
  if (signal.kind !== 'move' && signal.kind !== 'jump') return { state, effects: [] };
  const { facelets } = signal;
  const { goal, phase } = state;
  const next: DrillState = { ...state, facelets };
  if (goal === null || phase === 'waiting') return { state: next, effects: [] };
  const isThere = isDone(goal.kind, facelets, goal.cross);

  if (signal.kind === 'jump') {
    switch (phase) {
      case 'setting':
      case 'ready':
        if (facelets !== goal.facelets) return lost(next);
        return phase === 'ready'
          ? { state: next, effects: [] }
          : arrived(next, { cubeMs: null, heardAt: at });
      case 'executing':
        return isThere
          ? finished({ ...next, broken: true }, at)
          : { state: { ...next, broken: true }, effects: [] };
      case 'done':
        return { state: next, effects: [] };
    }
  }

  const { move, cubeMs, heardAt } = signal;
  switch (phase) {
    case 'setting': {
      const made = [...state.made, move];
      const on: DrillState = { ...next, made, progress: followScramble(state.way, made) };
      // However it got there.
      if (facelets === goal.facelets) return arrived(on, { cubeMs, heardAt });
      return on.progress.wrong > MOST_WRONG ? lost(on) : { state: on, effects: [] };
    }

    case 'ready': {
      const started: DrillState = {
        ...next,
        phase: 'executing',
        turns: [{ move, cubeMs, heardAt }],
      };
      if (!isThere) return { state: started, effects: [{ kind: 'start' }] };
      const end = finished(started, heardAt);
      return { state: end.state, effects: [{ kind: 'start' }, ...end.effects] };
    }

    case 'executing': {
      const on: DrillState = { ...next, turns: [...state.turns, { move, cubeMs, heardAt }] };
      return isThere ? finished(on, heardAt) : { state: on, effects: [] };
    }

    case 'done':
      if (heardAt - state.doneAt <= REST_MS) return { state: next, effects: [] };
      return { state: restDrill(facelets), effects: [{ kind: 'next' }] };
  }
}
