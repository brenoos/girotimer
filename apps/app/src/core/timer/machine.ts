/**
 * Timer state machine. Pure functions, also marked as worklets so the UI
 * thread can run them straight from gesture handlers and frame callbacks
 * (no round-trip to JS while timing). The directive is a plain string, so
 * this file stays ordinary TypeScript for tests.
 *
 * Every input source (touch, keyboard, later a Bluetooth timer) feeds the
 * same `press` / `release` / `tick` events.
 *
 *   idle ──press──▶ holding ──tick ≥ holdMs──▶ ready ──release──▶ running
 *     ▲               │ release (too early)                         │ press
 *     └───────────────┘                                             ▼
 *     ◀─────────────────────────release──────────────────────── stopping
 *
 * With WCA inspection on, a tap first starts the 15 s inspection, and the
 * hold happens during it (an early release goes back to inspecting):
 *
 *   idle ──press──▶ starting ──release──▶ inspecting ──press──▶ holding ▶ …
 *
 * With a smart timer connected (`external`), the timer drives the same
 * phases through `device` events and its own measured time is kept; touches
 * only start inspection.
 *
 * With a smart cube, `cube` events: scrambled, it starts the inspection (or
 * shows zero), its first turn starts the time and the last one stops it. A
 * touch only stops, and with no turn to go it would have stopped by itself:
 * whoever follows the cube knows the penalty.
 */

import type { Penalty } from '../format/time';
import type { SmartTimerSignal } from '../smartTimer/types';

/** WCA inspection: 15 s, then +2 until 17 s, then DNF (regulation A3a1, 10f). */
export const INSPECTION_MS = 15_000;
export const INSPECTION_LIMIT_MS = 17_000;
/** Judges call out 8 and 12 seconds (regulation A3a2). */
export const INSPECTION_WARNINGS = [8_000, 12_000] as const;

export type TimerState =
  | { phase: 'idle' }
  /** Finger down to start inspection; inspection starts on release. */
  | { phase: 'starting' }
  | { phase: 'inspecting'; inspectionAt: number }
  | { phase: 'holding'; pressedAt: number; inspectionAt?: number }
  | { phase: 'ready'; pressedAt: number; inspectionAt?: number }
  | { phase: 'running'; startedAt: number; inspectionMs?: number }
  /** Stopped on press; waits for the release so it doesn't start a new hold. */
  | { phase: 'stopping'; elapsedMs: number };

export type TimerEvent =
  | { type: 'press'; at: number }
  | { type: 'release'; at: number }
  | { type: 'tick'; at: number }
  | { type: 'cancel' }
  /** From a smart timer; `ms` is its measured time (stopped) or elapsed time (running). */
  | { type: 'device'; signal: SmartTimerSignal; at: number; ms?: number }
  /** From a smart cube; `ms` is the time by its own clock (stopped), when it can be told. */
  | { type: 'cube'; signal: CubeTimerSignal; at: number; ms?: number; penalty?: Penalty };

/** Scrambled, not any more, the first turn, and the last one. */
export type CubeTimerSignal = 'ready' | 'unready' | 'start' | 'stop';

export type TimerConfiguration = {
  /** How long the press must last before release starts the timer. */
  holdMs: number;
  /** WCA inspection before each solve. */
  inspection?: boolean;
  /**
   * A smart timer is connected: it starts and stops solves, not touches. Or a
   * cube, which starts them: a touch stops one that isn't going to end solved.
   */
  external?: 'timer' | 'cube' | null;
};

export const DEFAULT_TIMER_CONFIGURATION: TimerConfiguration = { holdMs: 300, inspection: false };

export type Transition = {
  state: TimerState;
  /** Set once, on the transition that ends a solve. */
  finishedMs?: number;
  /** With `finishedMs`: the penalty inspection earned ('none' without inspection). */
  penalty?: Penalty;
  /** With `finishedMs`, when the solve had inspection. */
  inspectionMs?: number;
  /**
   * The smart timer was reset between solves, or the cube is scrambled: the
   * screen shows zero too. False: it goes back to the last time.
   */
  zeroed?: boolean;
  /** With `finishedMs`: a touch stopped it, not a device. */
  byHand?: boolean;
};

export const initialTimerState: TimerState = { phase: 'idle' };

/** Penalty for an inspection that lasted `ms`. */
export function inspectionPenalty(ms: number): Penalty {
  'worklet';
  if (ms > INSPECTION_LIMIT_MS) return 'dnf';
  if (ms > INSPECTION_MS) return 'plus2';
  return 'none';
}

/**
 * What the screen shows during inspection: the seconds counting up, 0 … 15,
 * so they match the spoken 8 and 12 seconds; then +2, then DNF.
 */
export function inspectionText(elapsedMs: number): string {
  'worklet';
  if (elapsedMs > INSPECTION_LIMIT_MS) return 'DNF';
  if (elapsedMs > INSPECTION_MS) return '+2';
  return String(Math.floor(Math.max(0, elapsedMs) / 1000));
}

function start(at: number, inspectionAt: number | undefined): TimerState {
  'worklet';
  return inspectionAt === undefined
    ? { phase: 'running', startedAt: at }
    : { phase: 'running', startedAt: at, inspectionMs: at - inspectionAt };
}

function hold(at: number, inspectionAt: number | undefined): TimerState {
  'worklet';
  return inspectionAt === undefined
    ? { phase: 'holding', pressedAt: at }
    : { phase: 'holding', pressedAt: at, inspectionAt };
}

/** Ends a solve with `elapsedMs`, applying the inspection penalty if there was one. */
function finish(elapsedMs: number, inspectionMs: number | undefined): Transition {
  'worklet';
  const done: Transition = {
    state: { phase: 'stopping', elapsedMs },
    finishedMs: elapsedMs,
    penalty: 'none',
  };
  if (inspectionMs !== undefined) {
    done.penalty = inspectionPenalty(inspectionMs);
    done.inspectionMs = inspectionMs;
  }
  return done;
}

/** Ends a solve a device stopped: no finger is down, so there is no release to wait for. */
function finishWithoutTouch(elapsedMs: number, inspectionMs: number | undefined): Transition {
  'worklet';
  const done = finish(elapsedMs, inspectionMs);
  done.state = { phase: 'idle' };
  return done;
}

/** The heavier of two penalties: a solve has one. */
export function worstPenalty(first: Penalty, second: Penalty): Penalty {
  'worklet';
  if (first === 'dnf' || second === 'dnf') return 'dnf';
  return first === 'plus2' || second === 'plus2' ? 'plus2' : 'none';
}

/** The inspection a state belongs to, if any. */
function inspectionOf(state: TimerState): number | undefined {
  'worklet';
  if (state.phase === 'inspecting' || state.phase === 'holding' || state.phase === 'ready') {
    return state.inspectionAt;
  }
  return undefined;
}

/** Where a smart timer's signal takes the timer. The device is always right. */
function deviceTransition(
  state: TimerState,
  event: Extract<TimerEvent, { type: 'device' }>,
  configuration: TimerConfiguration,
): Transition {
  'worklet';
  const inspectionAt = inspectionOf(state);
  const back: TimerState =
    inspectionAt === undefined ? { phase: 'idle' } : { phase: 'inspecting', inspectionAt };

  switch (event.signal) {
    case 'handsOn':
      if (state.phase === 'idle' || state.phase === 'stopping' || state.phase === 'inspecting') {
        return { state: hold(event.at, inspectionAt) };
      }
      return { state };

    case 'handsOff':
      if (state.phase === 'holding' || state.phase === 'ready') return { state: back };
      return { state };

    case 'getSet':
      if (state.phase === 'holding') return { state: { ...state, phase: 'ready' } };
      if (state.phase === 'idle' || state.phase === 'stopping' || state.phase === 'inspecting') {
        const held = hold(event.at, inspectionAt);
        return { state: { ...held, phase: 'ready' } as TimerState };
      }
      return { state };

    case 'running':
      if (state.phase === 'running') return { state };
      return { state: start(event.at - (event.ms ?? 0), inspectionAt) };

    case 'stopped':
      if (event.ms === undefined) return { state };
      if (state.phase === 'running') return finishWithoutTouch(event.ms, state.inspectionMs);
      // The start got lost on the way: the timer's time still counts.
      if (state.phase === 'holding' || state.phase === 'ready') {
        return finishWithoutTouch(
          event.ms,
          inspectionAt === undefined ? undefined : event.at - event.ms - inspectionAt,
        );
      }
      return { state };

    case 'reset':
      if (state.phase === 'idle' || state.phase === 'stopping') {
        // GAN's reset button starts inspection from idle, like in csTimer;
        // otherwise it clears the screen, like the timer's own display.
        if (configuration.inspection) {
          return { state: { phase: 'inspecting', inspectionAt: event.at } };
        }
        return { state: { phase: 'idle' }, zeroed: true };
      }
      return { state: { phase: 'idle' } };

    case 'idle':
      // QiYi reports its reset as idle. An app inspection carries on.
      if (state.phase === 'inspecting' || state.phase === 'starting') return { state };
      if (state.phase === 'idle' || state.phase === 'stopping') {
        return { state: { phase: 'idle' }, zeroed: true };
      }
      return { state: back.phase === 'inspecting' ? back : { phase: 'idle' } };
  }
}

/** Where a smart cube's signal takes the timer. */
function cubeTransition(
  state: TimerState,
  event: Extract<TimerEvent, { type: 'cube' }>,
  configuration: TimerConfiguration,
): Transition {
  'worklet';
  switch (event.signal) {
    case 'ready':
      if (state.phase === 'running' || inspectionOf(state) !== undefined) return { state };
      return configuration.inspection
        ? { state: { phase: 'inspecting', inspectionAt: event.at } }
        : { state: { phase: 'idle' }, zeroed: true };

    case 'unready':
      if (state.phase === 'running') return { state };
      return { state: { phase: 'idle' }, zeroed: false };

    case 'start':
      if (state.phase === 'running') return { state };
      return { state: start(event.at, inspectionOf(state)) };

    case 'stop': {
      if (state.phase !== 'running') return { state };
      const done = finishWithoutTouch(
        event.ms ?? Math.max(0, event.at - state.startedAt),
        state.inspectionMs,
      );
      done.penalty = worstPenalty(done.penalty ?? 'none', event.penalty ?? 'none');
      return done;
    }
  }
}

/** Touches with a smart cube: they only stop the time. */
function cubeTouch(state: TimerState, event: TimerEvent): Transition {
  'worklet';
  if (event.type === 'press' && state.phase === 'running') {
    const done = finish(Math.max(0, event.at - state.startedAt), state.inspectionMs);
    done.byHand = true;
    return done;
  }
  if (event.type !== 'release') return { state };
  // A press that began before the cube took over ends with nothing started.
  if (state.phase === 'holding' || state.phase === 'ready') {
    const { inspectionAt } = state;
    return {
      state: inspectionAt === undefined ? { phase: 'idle' } : { phase: 'inspecting', inspectionAt },
    };
  }
  if (state.phase === 'stopping' || state.phase === 'starting') return { state: { phase: 'idle' } };
  return { state };
}

/**
 * Touches with a smart timer connected: a tap (press, then release) starts
 * inspection; everything else is the timer's job.
 */
function externalTouch(state: TimerState, event: TimerEvent, inspection: boolean): Transition {
  'worklet';
  if (
    event.type === 'press' &&
    inspection &&
    (state.phase === 'idle' || state.phase === 'stopping')
  ) {
    return { state: { phase: 'starting' } };
  }
  if (event.type === 'release' && state.phase === 'starting') {
    return { state: { phase: 'inspecting', inspectionAt: event.at } };
  }
  return { state };
}

export function transition(
  state: TimerState,
  event: TimerEvent,
  configuration: TimerConfiguration,
): Transition {
  'worklet';
  if (event.type === 'cancel') return { state: { phase: 'idle' } };
  // Inspection past 17 s: the solve ends as a DNF (WCA A3d1), back to idle.
  if (event.type === 'tick') {
    const inspectionAt = inspectionOf(state);
    if (inspectionAt !== undefined && event.at - inspectionAt > INSPECTION_LIMIT_MS) {
      return {
        state: { phase: 'idle' },
        finishedMs: 0,
        penalty: 'dnf',
        inspectionMs: event.at - inspectionAt,
      };
    }
  }
  if (event.type === 'device') return deviceTransition(state, event, configuration);
  if (event.type === 'cube') return cubeTransition(state, event, configuration);
  if (configuration.external === 'cube') return cubeTouch(state, event);
  if (configuration.external) return externalTouch(state, event, !!configuration.inspection);

  switch (state.phase) {
    case 'idle':
      if (event.type === 'press') {
        if (configuration.inspection) return { state: { phase: 'starting' } };
        return { state: hold(event.at, undefined) };
      }
      return { state };

    case 'starting':
      if (event.type === 'release') {
        return { state: { phase: 'inspecting', inspectionAt: event.at } };
      }
      return { state };

    case 'inspecting':
      if (event.type === 'press') return { state: hold(event.at, state.inspectionAt) };
      return { state };

    case 'holding':
      if (event.type === 'tick' && event.at - state.pressedAt >= configuration.holdMs) {
        return { state: { ...state, phase: 'ready' } };
      }
      if (event.type === 'release') {
        // A release right at the threshold still counts as ready.
        if (event.at - state.pressedAt >= configuration.holdMs) {
          return { state: start(event.at, state.inspectionAt) };
        }
        if (state.inspectionAt !== undefined) {
          return { state: { phase: 'inspecting', inspectionAt: state.inspectionAt } };
        }
        return { state: { phase: 'idle' } };
      }
      return { state };

    case 'ready':
      if (event.type === 'release') return { state: start(event.at, state.inspectionAt) };
      return { state };

    case 'running':
      if (event.type === 'press') {
        const done = finish(Math.max(0, event.at - state.startedAt), state.inspectionMs);
        done.byHand = true;
        return done;
      }
      return { state };

    case 'stopping':
      if (event.type === 'release') return { state: { phase: 'idle' } };
      return { state };
  }
}

/** Milliseconds to show on screen for a state, given the current time. */
export function displayedMs(state: TimerState, now: number, lastResultMs: number): number {
  'worklet';
  switch (state.phase) {
    case 'running':
      return Math.max(0, now - state.startedAt);
    case 'stopping':
      return state.elapsedMs;
    default:
      return lastResultMs;
  }
}
