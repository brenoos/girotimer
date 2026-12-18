import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useManualGesture } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  useReducedMotion,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import type { DeviceKind } from '@/core/devices/identify';
import { formatDuration, type Penalty, type Precision } from '@/core/format/time';
import type { SmartTimerEvent } from '@/core/smartTimer/types';
import { createClickGuard, type MouseEventType } from '@/core/timer/clickGuard';
import { keyDown, keyUp, type KeyAction } from '@/core/timer/keys';
import {
  initialTimerState,
  INSPECTION_WARNINGS,
  inspectionText,
  transition,
  type CubeTimerSignal,
  type TimerEvent,
  type TimerState,
} from '@/core/timer/machine';
import { useFocusMode } from '@/state/focus';
import { useTimerSurface, type SurfaceHost } from '@/state/timerSurface';
import { timerTouch } from '@/state/timerTouch';
import { subscribeToSmartTimer } from '@/state/device';
import { hasLayer } from '@/ui/components/layers';
import { fading } from '@/ui/fade';

import { useAwakeWhile } from './keepAwake';

/** Monotonic clock, callable from the UI thread and the JS thread. */
function now(): number {
  'worklet';
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

type Options = {
  holdMs: number;
  precision: Precision;
  /** WCA inspection before each solve. */
  inspection: boolean;
  /**
   * A smart timer is connected: it starts and stops solves; touches only start
   * inspection. With a cube they only stop, unless it is scrambled and the
   * hand starts (then it is null).
   */
  external: 'timer' | 'cube' | null;
  /** Times are typed in: touches and keys aren't the timer's. */
  manual: boolean;
  /** While a solve runs, the screen shows a word: the time isn't written. */
  hideTime: boolean;
  /** The device dropped in the middle of a solve, which was cancelled. */
  onDeviceLost: (kind: DeviceKind) => void;
  /** The time started, by hand or not. */
  onStart: () => void;
  /** A running solve was given up. */
  onCancel: () => void;
  /** Spoken at 8 s and 12 s of inspection; null to stay silent. */
  warnings: { texts: readonly [string, string]; language: string } | null;
  /** Text shown while idle (last solve with its penalty, or 0.00). */
  idleText: string;
  /** The idle time in milliseconds, which rolls down to zero when the timer is ready. */
  idleMs: number;
  /** The screen shows zero (a cube is scrambled): a change in the last time waits. */
  keepZero?: boolean;
  /** Disabled while there's no scramble to solve. */
  enabled: boolean;
  /**
   * Who lays the whole-screen layer that stops a solve (`useTimerSurface`);
   * null where the screen's touches aren't the timer's (times typed in).
   */
  surface: SurfaceHost | null;
  onFinish: (result: TimerResult) => void;
};

export type TimerResult = {
  ms: number;
  penalty: Penalty;
  inspectionMs?: number;
  /** A touch stopped it, not a device. */
  byHand?: boolean;
};

/** How long the number takes to roll down to zero (ready, or a smart timer reset). */
const ZERO_ROLL_MS = 260;
/** Fast start, gentle landing on 0.00. */
const ZERO_ROLL_EASING = Easing.out(Easing.cubic);

/** Phases where the timer owns the screen (focus mode) and frames run. */
function isTiming(phase: TimerState['phase']): boolean {
  'worklet';
  return phase !== 'idle' && phase !== 'stopping';
}

/** The timers on the screen, one over the other (training): only the last hears the device. */
const engines: object[] = [];

/** When the state is part of an inspection, the moment it began. */
function inspectionStart(timerState: TimerState): number | undefined {
  'worklet';
  if (timerState.phase === 'inspecting') return timerState.inspectionAt;
  if (timerState.phase === 'holding' || timerState.phase === 'ready') {
    return timerState.inspectionAt;
  }
  return undefined;
}

/**
 * Drives the timer: touches are handled on the UI thread, the number is
 * updated every frame on the UI thread, and React only hears about phase
 * changes (focus mode, haptics) and the finished time.
 */
export function useTimerEngine({
  holdMs,
  precision,
  inspection,
  external,
  manual,
  hideTime,
  onDeviceLost,
  onStart,
  onCancel,
  warnings,
  idleText,
  idleMs,
  keepZero = false,
  enabled,
  surface,
  onFinish,
}: Options) {
  const state = useSharedValue<TimerState>(initialTimerState);
  const text = useSharedValue(idleText);
  const configuration = useSharedValue({
    holdMs,
    precision,
    enabled,
    inspection,
    external,
    hideTime,
  });
  /** How many inspection warnings were already given this solve. */
  const warned = useSharedValue(0);
  const setFocus = useFocusMode((store) => store.setActive);
  /** From the first touch until the last finger leaves after the time stops. */
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    configuration.set({ holdMs, precision, enabled, inspection, external, hideTime });
  }, [configuration, holdMs, precision, enabled, inspection, external, hideTime]);

  // Keep the idle text in step with the latest solve (penalties, deletions).
  const lastText = useSharedValue(idleText);
  const lastMs = useSharedValue(idleMs);
  /** The screen shows 0.00 after a smart timer reset, until the next solve. */
  const zeroed = useSharedValue(false);
  const keptZero = useRef(keepZero);
  useEffect(() => {
    keptZero.current = keepZero;
  }, [keepZero]);
  useEffect(() => {
    lastText.set(idleText);
    lastMs.set(idleMs);
    if (keptZero.current) return;
    zeroed.set(false);
    // A device that stopped the time leaves it stopped: its solve is already this one.
    if (state.get().phase === 'idle' || state.get().phase === 'stopping') text.set(idleText);
  }, [idleText, idleMs, lastText, lastMs, state, text, zeroed]);

  const reduceMotion = useReducedMotion();
  // The roll to zero runs as an animation on the UI thread, so it plays in
  // any phase; the reaction writes each step into the number while it runs.
  const rollValue = useSharedValue(0);
  const rolling = useSharedValue(false);
  useAnimatedReaction(
    () => rollValue.get(),
    (value) => {
      if (rolling.get()) text.set(formatDuration(value, configuration.get().precision));
    },
  );

  // Handlers registered once (keyboard, smart timer) would otherwise keep the
  // first render's callbacks, and save solves to the session of that render.
  const latest = useRef({ onFinish, onDeviceLost, onStart, onCancel, warnings });
  useEffect(() => {
    latest.current = { onFinish, onDeviceLost, onStart, onCancel, warnings };
  });

  // Order matters below: worklets are constants after the Babel transform, so
  // each one must be declared before the worklets that capture it.
  const onPhase = (phase: TimerState['phase'], previous: TimerState['phase']) => {
    setFocus(isTiming(phase));
    setBusy(phase !== 'idle');
    if (phase === 'running') latest.current.onStart();
    if (phase === 'idle' && previous === 'running') latest.current.onCancel();
    if (phase === 'ready' && Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    if (phase === 'running' || phase === 'idle') void Speech.stop();
  };

  const warn = (index: number) => {
    if (Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
    const current = latest.current.warnings;
    if (current) Speech.speak(current.texts[index]!, { language: current.language });
  };

  const finish = (result: TimerResult) => {
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    latest.current.onFinish(result);
  };

  const rollToZero = (from: number) => {
    'worklet';
    // No animation would write the zero: it ends before it starts.
    if (reduceMotion) {
      rolling.set(false);
      text.set(formatDuration(0, configuration.get().precision));
      return;
    }
    rolling.set(true);
    rollValue.set(
      withSequence(
        withTiming(from, { duration: 0 }),
        withTiming(0, { duration: ZERO_ROLL_MS, easing: ZERO_ROLL_EASING }, (finished) => {
          if (finished) rolling.set(false);
        }),
      ),
    );
  };

  const stopRolling = () => {
    'worklet';
    rolling.set(false);
    cancelAnimation(rollValue);
  };

  // The frames of a solve: an animation on the UI thread, started and stopped
  // by the phase itself. (A frame callback is turned on from React, which can
  // be busy for a while: until then the hold never showed ready, nor the time
  // running, though both had begun.)
  const clock = useSharedValue(0);
  const startClock = () => {
    'worklet';
    clock.set(
      withRepeat(
        withTiming(clock.get() + 1, { duration: 1000, easing: Easing.linear, ...fading }),
        -1,
        false,
        undefined,
        fading.reduceMotion,
      ),
    );
  };
  const stopClock = () => {
    'worklet';
    cancelAnimation(clock);
  };

  const dispatch = (event: TimerEvent) => {
    'worklet';
    if (!configuration.get().enabled && state.get().phase === 'idle') return;
    const previousState = state.get();
    const previous = previousState.phase;
    const {
      holdMs: hold,
      inspection: inspect,
      precision: digits,
      external: device,
    } = configuration.get();
    const result = transition(state.get(), event, {
      holdMs: hold,
      inspection: inspect,
      external: device,
    });
    state.set(result.state);
    timerTouch.timing.set(isTiming(result.state.phase));
    timerTouch.underWay.set(result.state.phase !== 'idle');
    if (isTiming(result.state.phase) !== isTiming(previous)) {
      if (isTiming(result.state.phase)) startClock();
      else stopClock();
    }
    // A new inspection, from a tap or a smart timer's reset (not an early
    // release back into the same inspection).
    if (result.state.phase === 'inspecting' && inspectionStart(previousState) === undefined) {
      stopRolling();
      warned.set(0);
      text.set(inspectionText(0));
    }
    // Ready to start: the last time rolls down to zero (inspection keeps its count).
    if (
      result.state.phase === 'ready' &&
      previous !== 'ready' &&
      inspectionStart(result.state) === undefined
    ) {
      rollToZero(zeroed.get() ? 0 : lastMs.get());
    }
    // The smart timer was reset, or the cube is scrambled: zero here too.
    if (result.zeroed && !zeroed.get()) {
      zeroed.set(true);
      rollToZero(lastMs.get());
    }
    if (result.zeroed === false && zeroed.get()) {
      zeroed.set(false);
      stopRolling();
      text.set(lastText.get());
    }
    if (result.state.phase === 'running' && previous !== 'running') {
      stopRolling();
      // Given up, the screen goes back to the last time.
      zeroed.set(false);
      text.set(formatDuration(0, digits));
    }
    if (result.state.phase === 'idle' && previous !== 'idle' && previous !== 'stopping') {
      // Cancelled before a result: back to what the screen showed before.
      stopRolling();
      text.set(zeroed.get() ? formatDuration(0, digits) : lastText.get());
    }
    if (result.finishedMs !== undefined) {
      zeroed.set(false);
      text.set(result.penalty === 'dnf' ? 'DNF' : formatDuration(result.finishedMs, digits));
      scheduleOnRN(finish, {
        ms: result.finishedMs,
        penalty: result.penalty ?? 'none',
        inspectionMs: result.inspectionMs,
        byHand: result.byHand,
      });
    }
    if (previous !== result.state.phase) {
      const over = result.finishedMs !== undefined && result.state.phase === 'idle';
      scheduleOnRN(onPhase, result.state.phase, over ? 'stopping' : previous);
    }
  };

  // Smart timer signals are timestamped on the UI thread, with the same clock
  // the timing frames read.
  const receive = (event: SmartTimerEvent) => {
    'worklet';
    dispatch({ type: 'device', signal: event.signal, ms: event.ms, at: now() });
  };

  const receiveFromCube = (signal: CubeTimerSignal, ms?: number, penalty?: Penalty) => {
    'worklet';
    dispatch({ type: 'cube', signal, ms, penalty, at: now() });
  };

  const deviceLost = (kind: DeviceKind) => latest.current.onDeviceLost(kind);

  const lose = (kind: DeviceKind) => {
    'worklet';
    const { phase } = state.get();
    if (!isTiming(phase)) return;
    dispatch({ type: 'cancel' });
    // With a cube, no time has been made before its first turn.
    if (kind === 'timer' || phase === 'running') scheduleOnRN(deviceLost, kind);
  };

  const giveUp = () => {
    'worklet';
    dispatch({ type: 'cancel' });
  };

  /** Android's Back during a solve: the time stops, as with any key on a computer. */
  const back = () => {
    'worklet';
    const { phase } = state.get();
    if (phase === 'running') {
      const at = now();
      dispatch({ type: 'press', at });
      dispatch({ type: 'release', at });
    } else if (phase !== 'stopping') {
      // Nothing is timed yet (inspection, a hold): called off.
      dispatch({ type: 'cancel' });
    }
  };

  useEffect(
    () => {
      const self = {};
      engines.push(self);
      const unsubscribe = subscribeToSmartTimer((event) => {
        if (engines[engines.length - 1] !== self) return;
        if (event.signal === 'disconnected') scheduleOnUI(lose, 'timer');
        else scheduleOnUI(receive, event);
      });
      return () => {
        engines.splice(engines.indexOf(self), 1);
        unsubscribe();
      };
    },
    // receive and lose only read shared values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Every frame while timing: ticks the hold, updates the number.
  const step = () => {
    'worklet';
    const current = state.get();
    const at = now();
    // Ticks promote a hold to ready, and end an inspection that passes 17 s.
    if (current.phase === 'holding' || inspectionStart(current) !== undefined) {
      dispatch({ type: 'tick', at });
    } else if (current.phase === 'running' && !configuration.get().hideTime) {
      text.set(formatDuration(at - current.startedAt, configuration.get().precision));
    }
    const since = inspectionStart(state.get());
    if (since !== undefined) {
      const elapsed = at - since;
      text.set(inspectionText(elapsed));
      const next = warned.get();
      if (next < INSPECTION_WARNINGS.length && elapsed >= INSPECTION_WARNINGS[next]!) {
        warned.set(next + 1);
        scheduleOnRN(warn, next);
      }
    }
  };
  // The clock moves in every frame while it runs (see `startClock`).
  useAnimatedReaction(
    () => clock.get(),
    () => {
      if (isTiming(state.get().phase)) step();
    },
  );

  const touches = {
    onTouchesDown: (event: { numberOfTouches: number }) => {
      'worklet';
      // Only the first finger presses; a second hand joining is part of the same press.
      if (event.numberOfTouches <= 1) dispatch({ type: 'press', at: now() });
    },
    onTouchesUp: (event: { numberOfTouches: number }) => {
      'worklet';
      if (event.numberOfTouches <= 1) dispatch({ type: 'release', at: now() });
    },
    onTouchesCancel: () => {
      'worklet';
      dispatch({ type: 'cancel' });
    },
  };
  // The area around the number, and the same touches over the whole screen
  // while a solve is under way (a gesture belongs to one detector).
  const gesture = useManualGesture(touches);
  const anywhere = useManualGesture(touches);

  // Keyboard: space holds and starts; any key stops; Escape cancels. Only
  // while the timer is on screen (not under a sheet or another tab), and
  // captured before the page sees it: space never also presses the button
  // that has focus after a click (Enter still does).
  const screenFocused = useIsFocused();
  useAwakeWhile(busy);
  // While a solve is under way Back never leaves the screen: it closed the app
  // and the time was lost. Added after zen's, so it is heard first.
  useEffect(() => {
    if (Platform.OS !== 'android' || !busy || !screenFocused) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      scheduleOnUI(back);
      return true;
    });
    return () => subscription.remove();
    // back only reads shared values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, screenFocused]);
  const covering = surface !== null && busy && screenFocused && !manual;
  useEffect(() => {
    if (!covering || surface === null) return;
    useTimerSurface.setState({ surface: { host: surface, gesture: anywhere } });
    return () => {
      if (useTimerSurface.getState().surface?.gesture === anywhere) {
        useTimerSurface.setState({ surface: null });
      }
    };
  }, [covering, surface, anywhere]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !screenFocused || manual) return;
    const isTyping = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

    // Captured on the window, before anything else on the page: a key that is
    // the timer's goes no further. The key that stops a solve brings the last
    // solve's keys back (`useSolveShortcuts`), and they heard it too.
    const act = (event: KeyboardEvent, { event: type, taken }: KeyAction) => {
      if (taken) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (type === 'cancel') dispatch({ type });
      else if (type !== null) dispatch({ type, at: now() });
    };
    const down = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      act(event, keyDown(state.get().phase, event, hasLayer()));
    };
    const up = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      act(event, keyUp(state.get().phase, event));
    };

    // A touch that lands while a solve is under way is the timer's, and so is
    // the click the browser makes of it once the finger leaves (see `clickGuard`):
    // only where the timer takes touches, over the whole screen then (`surface`).
    // A cube's training has none, and its buttons (Restart, End) work mid-solve.
    const takesTouches = surface !== null;
    const guard = createClickGuard();
    const pointerDown = () => guard.down(takesTouches && state.get().phase !== 'idle');
    const pointerUp = () => guard.up(now());
    const mouse = (event: MouseEvent) => {
      if (!guard.swallows(event.type as MouseEventType, now())) return;
      event.preventDefault();
      event.stopPropagation();
    };

    const capture = { capture: true };
    const listeners = [
      ['keydown', down],
      ['keyup', up],
      ['pointerdown', pointerDown],
      ['pointerup', pointerUp],
      ['pointercancel', pointerUp],
      ['mousedown', mouse],
      ['mouseup', mouse],
      ['click', mouse],
    ] as const;
    for (const [type, listener] of listeners) {
      window.addEventListener(type, listener as EventListener, capture);
    }
    return () => {
      for (const [type, listener] of listeners) {
        window.removeEventListener(type, listener as EventListener, capture);
      }
    };
    // dispatch only reads shared values, so it doesn't need to be a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, screenFocused, manual, surface]);

  // Leaving the screen mid-solve: cancel and bring the chrome back.
  useEffect(
    () => () => {
      state.set(initialTimerState);
      cancelAnimation(clock);
      setFocus(false);
      timerTouch.timing.set(false);
      timerTouch.underWay.set(false);
    },
    [state, clock, setFocus],
  );

  /** During inspection: 0, 1 past the 8 s call, 2 past the 12 s call (colors the number). */
  const inspectionLevel = useDerivedValue(() =>
    inspectionStart(state.get()) === undefined ? 0 : warned.get(),
  );

  /** What a smart cube says to the timer. */
  const cube = {
    say: (signal: CubeTimerSignal, ms?: number, penalty?: Penalty) =>
      scheduleOnUI(receiveFromCube, signal, ms, penalty),
    lost: () => scheduleOnUI(lose, 'cube'),
    cancel: () => scheduleOnUI(giveUp),
  };

  return { gesture, state, text, inspectionLevel, cube };
}
