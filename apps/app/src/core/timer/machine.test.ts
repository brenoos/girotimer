import { describe, expect, it } from 'vitest';

import type { Penalty } from '../format/time';

import {
  displayedMs,
  initialTimerState,
  inspectionPenalty,
  inspectionText,
  transition,
  type CubeTimerSignal,
  type TimerConfiguration,
  type TimerEvent,
  type TimerState,
  type Transition,
} from './machine';

const standard: TimerConfiguration = { holdMs: 300 };

function run(
  events: TimerEvent[],
  start: TimerState = initialTimerState,
  configuration: TimerConfiguration = standard,
) {
  let state = start;
  const finished: number[] = [];
  const results: Transition[] = [];
  for (const event of events) {
    const result = transition(state, event, configuration);
    state = result.state;
    if (result.finishedMs !== undefined) {
      finished.push(result.finishedMs);
      results.push(result);
    }
  }
  return { state, finished, results };
}

describe('timer machine', () => {
  it('runs a full solve: hold, release, stop, release', () => {
    const { state, finished } = run([
      { type: 'press', at: 1000 },
      { type: 'tick', at: 1350 },
      { type: 'release', at: 1400 },
      { type: 'press', at: 11_400 },
      { type: 'release', at: 11_500 },
    ]);
    expect(finished).toEqual([10_000]);
    expect(state).toEqual({ phase: 'idle' });
  });

  it('becomes ready only after the hold time', () => {
    expect(
      run([
        { type: 'press', at: 0 },
        { type: 'tick', at: 299 },
      ]).state.phase,
    ).toBe('holding');
    expect(
      run([
        { type: 'press', at: 0 },
        { type: 'tick', at: 300 },
      ]).state.phase,
    ).toBe('ready');
  });

  it('returns to idle when released too early', () => {
    const { state, finished } = run([
      { type: 'press', at: 0 },
      { type: 'release', at: 120 },
    ]);
    expect(state.phase).toBe('idle');
    expect(finished).toEqual([]);
  });

  it('starts when released at the threshold even without a tick', () => {
    const { state } = run([
      { type: 'press', at: 0 },
      { type: 'release', at: 300 },
    ]);
    expect(state).toEqual({ phase: 'running', startedAt: 300 });
  });

  it('does not start a new hold with the release that stopped the timer', () => {
    const { state, finished } = run([
      { type: 'press', at: 0 },
      { type: 'release', at: 400 },
      { type: 'press', at: 5_400 },
      { type: 'tick', at: 6_000 },
      { type: 'release', at: 6_000 },
    ]);
    expect(finished).toEqual([5_000]);
    expect(state.phase).toBe('idle');
  });

  it('cancels from any state', () => {
    const { state, finished } = run([
      { type: 'press', at: 0 },
      { type: 'release', at: 400 },
      { type: 'cancel' },
    ]);
    expect(state.phase).toBe('idle');
    expect(finished).toEqual([]);
  });

  it('shows elapsed time while running and the result afterwards', () => {
    expect(displayedMs({ phase: 'running', startedAt: 1000 }, 3_500, 0)).toBe(2_500);
    expect(displayedMs({ phase: 'stopping', elapsedMs: 9_870 }, 99_999, 0)).toBe(9_870);
    expect(displayedMs({ phase: 'idle' }, 99_999, 12_340)).toBe(12_340);
  });
});

describe('WCA inspection', () => {
  const inspecting: TimerConfiguration = { holdMs: 300, inspection: true };
  /** Tap to start inspection at 0, then hold at `holdAt` and start 400 ms later. */
  const solve = (holdAt: number, solveMs = 10_000) =>
    run(
      [
        { type: 'press', at: -100 },
        { type: 'release', at: 0 },
        { type: 'press', at: holdAt },
        { type: 'tick', at: holdAt + 350 },
        { type: 'release', at: holdAt + 400 },
        { type: 'press', at: holdAt + 400 + solveMs },
        { type: 'release', at: holdAt + 500 + solveMs },
      ],
      initialTimerState,
      inspecting,
    );

  it('starts inspection with a tap, then times the solve after a hold', () => {
    const { state, results } = solve(5_000);
    expect(results).toEqual([
      {
        state: { phase: 'stopping', elapsedMs: 10_000 },
        finishedMs: 10_000,
        byHand: true,
        penalty: 'none',
        inspectionMs: 5_400,
      },
    ]);
    expect(state.phase).toBe('idle');
  });

  it('gives +2 after 15 s and DNF after 17 s of inspection', () => {
    expect(solve(15_000).results[0]!.penalty).toBe('plus2');
    expect(solve(16_700).results[0]!.penalty).toBe('dnf');
    expect(solve(14_600).results[0]!.inspectionMs).toBe(15_000);
    expect(solve(14_600).results[0]!.penalty).toBe('none');
  });

  it('goes back to inspecting when the hold is too short', () => {
    const { state } = run(
      [
        { type: 'press', at: 0 },
        { type: 'release', at: 50 },
        { type: 'press', at: 3_000 },
        { type: 'release', at: 3_100 },
      ],
      initialTimerState,
      inspecting,
    );
    expect(state).toEqual({ phase: 'inspecting', inspectionAt: 50 });
  });

  it('counts up 0 to 15, then shows +2 and DNF', () => {
    expect(inspectionText(0)).toBe('0');
    expect(inspectionText(999)).toBe('0');
    expect(inspectionText(1_000)).toBe('1');
    expect(inspectionText(8_000)).toBe('8');
    expect(inspectionText(14_999)).toBe('14');
    expect(inspectionText(15_000)).toBe('15');
    expect(inspectionText(15_001)).toBe('+2');
    expect(inspectionText(17_001)).toBe('DNF');
    expect(inspectionPenalty(15_000)).toBe('none');
    expect(inspectionPenalty(17_000)).toBe('plus2');
    expect(inspectionPenalty(17_001)).toBe('dnf');
  });

  it('ends the solve as a DNF when inspection passes 17 s', () => {
    const inspecting: TimerConfiguration = { holdMs: 300, inspection: true };
    for (const start of [
      { phase: 'inspecting', inspectionAt: 0 } as TimerState,
      { phase: 'holding', pressedAt: 16_000, inspectionAt: 0 } as TimerState,
      { phase: 'ready', pressedAt: 16_000, inspectionAt: 0 } as TimerState,
    ]) {
      expect(
        transition(start, { type: 'tick', at: 16_900 }, inspecting).finishedMs,
      ).toBeUndefined();
      expect(transition(start, { type: 'tick', at: 17_100 }, inspecting)).toEqual({
        state: { phase: 'idle' },
        finishedMs: 0,
        penalty: 'dnf',
        inspectionMs: 17_100,
      });
    }
    // The same with a smart timer connected.
    expect(
      transition(
        { phase: 'inspecting', inspectionAt: 0 },
        { type: 'tick', at: 17_100 },
        {
          ...inspecting,
          external: 'timer',
        },
      ).penalty,
    ).toBe('dnf');
  });

  it('reports no penalty for solves without inspection', () => {
    const { results } = run([
      { type: 'press', at: 0 },
      { type: 'release', at: 400 },
      { type: 'press', at: 1_400 },
    ]);
    expect(results[0]).toEqual({
      state: { phase: 'stopping', elapsedMs: 1_000 },
      finishedMs: 1_000,
      byHand: true,
      penalty: 'none',
    });
  });
});

describe('smart timer', () => {
  const external: TimerConfiguration = { holdMs: 300, external: 'timer' };
  const withInspection: TimerConfiguration = { holdMs: 300, external: 'timer', inspection: true };
  const device = (
    signal: Extract<TimerEvent, { type: 'device' }>['signal'],
    at: number,
    ms?: number,
  ): TimerEvent =>
    ms === undefined ? { type: 'device', signal, at } : { type: 'device', signal, at, ms };

  it('follows the timer and keeps its measured time', () => {
    const { state, finished } = run(
      [
        device('handsOn', 0),
        device('getSet', 550),
        device('running', 700),
        // The app's clock says 9.330; the timer measured 9.312.
        device('stopped', 10_030, 9_312),
        device('reset', 12_000),
      ],
      initialTimerState,
      external,
    );
    expect(finished).toEqual([9_312]);
    expect(state).toEqual({ phase: 'idle' });
  });

  it('ignores touches and the hold time while a timer is connected', () => {
    const { state, finished } = run(
      [
        { type: 'press', at: 0 },
        { type: 'tick', at: 1_000 },
        { type: 'release', at: 1_100 },
      ],
      initialTimerState,
      external,
    );
    expect(state).toEqual({ phase: 'idle' });
    expect(finished).toEqual([]);
  });

  it('goes back when hands leave early', () => {
    const { state } = run(
      [device('handsOn', 0), device('handsOff', 200)],
      initialTimerState,
      external,
    );
    expect(state).toEqual({ phase: 'idle' });
  });

  it('starts from get set when the timer skips hands on (QiYi)', () => {
    const { finished } = run(
      [device('getSet', 0), device('running', 500, 20), device('stopped', 5_000, 4_520)],
      initialTimerState,
      external,
    );
    expect(finished).toEqual([4_520]);
  });

  it('dates the start back by the elapsed time the timer reports', () => {
    const { state } = run([device('running', 1_000, 250)], initialTimerState, external);
    expect(state).toEqual({ phase: 'running', startedAt: 750 });
  });

  it('is over as the timer stops: no finger is on the screen to lift', () => {
    const measured = [device('running', 0), device('stopped', 9_000, 9_000)];
    expect(run(measured, initialTimerState, external).state).toEqual({ phase: 'idle' });
    const startMissed = [device('getSet', 500), device('stopped', 8_000, 7_400)];
    expect(run(startMissed, initialTimerState, external).state).toEqual({ phase: 'idle' });
  });

  it('records a stop only once', () => {
    const { finished } = run(
      [device('running', 0), device('stopped', 9_000, 9_000), device('stopped', 9_050, 9_000)],
      initialTimerState,
      external,
    );
    expect(finished).toEqual([9_000]);
  });

  it('keeps the time when the start was missed', () => {
    const { finished } = run(
      [device('handsOn', 0), device('getSet', 500), device('stopped', 8_000, 7_400)],
      initialTimerState,
      external,
    );
    expect(finished).toEqual([7_400]);
  });

  it('starts inspection with a tap, then the timer takes over', () => {
    const { results } = run(
      [
        { type: 'press', at: 0 },
        { type: 'release', at: 100 },
        device('handsOn', 14_000),
        device('getSet', 14_500),
        device('running', 15_600),
        device('stopped', 25_600, 10_000),
      ],
      initialTimerState,
      withInspection,
    );
    // Inspection ran from 100 to 15_600: 15.5 s, a +2.
    expect(results[0]).toMatchObject({
      finishedMs: 10_000,
      penalty: 'plus2',
      inspectionMs: 15_500,
    });
  });

  it("starts inspection with GAN's reset button when inspection is on", () => {
    expect(run([device('reset', 50)], initialTimerState, withInspection).state).toEqual({
      phase: 'inspecting',
      inspectionAt: 50,
    });
    expect(run([device('reset', 50)], initialTimerState, external).state).toEqual({
      phase: 'idle',
    });
  });

  it('keeps an app inspection when the timer reports idle', () => {
    const inspecting: TimerState = { phase: 'inspecting', inspectionAt: 0 };
    expect(run([device('idle', 1_000)], inspecting, withInspection).state).toEqual(inspecting);
    const holding: TimerState = { phase: 'holding', pressedAt: 900, inspectionAt: 0 };
    expect(run([device('idle', 1_000)], holding, withInspection).state).toEqual(inspecting);
  });

  it('cancels a solve the timer resets', () => {
    const { state, finished } = run(
      [device('running', 0), device('reset', 3_000)],
      initialTimerState,
      external,
    );
    expect(state).toEqual({ phase: 'idle' });
    expect(finished).toEqual([]);
  });

  it('zeroes the screen when the timer is reset between solves', () => {
    const stopped = run(
      [device('running', 0), device('stopped', 9_000, 9_000)],
      initialTimerState,
      external,
    );
    expect(transition(stopped.state, device('reset', 12_000), external)).toEqual({
      state: { phase: 'idle' },
      zeroed: true,
    });
    // QiYi reports its reset as idle.
    expect(transition(stopped.state, device('idle', 12_000), external)).toEqual({
      state: { phase: 'idle' },
      zeroed: true,
    });
    // A reset mid-solve cancels it, which already shows the last time again.
    expect(
      transition({ phase: 'running', startedAt: 0 }, device('reset', 1_000), external),
    ).toEqual({
      state: { phase: 'idle' },
    });
  });
});

describe('smart cube', () => {
  const external: TimerConfiguration = { holdMs: 300, external: 'cube' };
  const withInspection: TimerConfiguration = { ...external, inspection: true };
  const cube = (
    signal: CubeTimerSignal,
    at: number,
    ms?: number,
    penalty?: Penalty,
  ): TimerEvent => ({ type: 'cube', signal, at, ms, penalty });
  const running: TimerState = { phase: 'running', startedAt: 1_000 };

  it('times from the first turn to the last, by its own clock', () => {
    const { state, results } = run(
      [cube('ready', 0), cube('start', 1_000), cube('stop', 11_030, 10_000)],
      initialTimerState,
      external,
    );
    expect(state).toEqual({ phase: 'idle' });
    expect(results).toEqual([{ state: { phase: 'idle' }, finishedMs: 10_000, penalty: 'none' }]);
  });

  it('is timed here when its own clock can not tell', () => {
    expect(transition(running, cube('stop', 9_000), external).finishedMs).toBe(8_000);
  });

  it('shows zero once it is scrambled, and the last time when it is not any more', () => {
    expect(transition({ phase: 'idle' }, cube('ready', 5), external)).toEqual({
      state: { phase: 'idle' },
      zeroed: true,
    });
    expect(transition({ phase: 'idle' }, cube('unready', 6), external)).toEqual({
      state: { phase: 'idle' },
      zeroed: false,
    });
  });

  it('starts inspection when scrambled, which the first turn ends', () => {
    const { state, results } = run(
      [cube('ready', 0), cube('start', 16_000), cube('stop', 26_000, 10_000)],
      initialTimerState,
      withInspection,
    );
    expect(state).toEqual({ phase: 'idle' });
    expect(results).toEqual([
      { state: { phase: 'idle' }, finishedMs: 10_000, penalty: 'plus2', inspectionMs: 16_000 },
    ]);
  });

  it('carries on the same inspection when told again', () => {
    const inspecting: TimerState = { phase: 'inspecting', inspectionAt: 0 };
    expect(transition(inspecting, cube('ready', 4_000), withInspection).state).toBe(inspecting);
  });

  it('ends inspection when it is not scrambled any more', () => {
    const inspecting: TimerState = { phase: 'inspecting', inspectionAt: 0 };
    expect(transition(inspecting, cube('unready', 4_000), withInspection).state).toEqual({
      phase: 'idle',
    });
  });

  it('keeps the heavier of the penalties', () => {
    const late: TimerState = { ...running, inspectionMs: 16_000 };
    expect(transition(late, cube('stop', 9_000, 8_000, 'dnf'), external).penalty).toBe('dnf');
    expect(transition(late, cube('stop', 9_000, 8_000, 'none'), external).penalty).toBe('plus2');
    expect(transition(running, cube('stop', 9_000, 8_000, 'plus2'), external).penalty).toBe(
      'plus2',
    );
  });

  it('is stopped by a touch, which starts nothing', () => {
    const { state, results } = run(
      [
        { type: 'press', at: 3_000 },
        { type: 'release', at: 3_100 },
      ],
      running,
      external,
    );
    expect(state).toEqual({ phase: 'idle' });
    expect(results).toEqual([
      {
        state: { phase: 'stopping', elapsedMs: 2_000 },
        finishedMs: 2_000,
        penalty: 'none',
        byHand: true,
      },
    ]);
    const held = run(
      [
        { type: 'press', at: 0 },
        { type: 'tick', at: 400 },
        { type: 'release', at: 500 },
      ],
      initialTimerState,
      withInspection,
    );
    expect(held.state).toEqual({ phase: 'idle' });
  });

  it('lets a press that began before it end, with nothing started', () => {
    const release: TimerEvent = { type: 'release', at: 900 };
    for (const phase of ['holding', 'ready'] as const) {
      expect(transition({ phase, pressedAt: 0 }, release, external)).toEqual({
        state: { phase: 'idle' },
      });
      expect(
        transition({ phase, pressedAt: 0, inspectionAt: 5 }, release, withInspection).state,
      ).toEqual({ phase: 'inspecting', inspectionAt: 5 });
    }
    expect(transition({ phase: 'starting' }, release, withInspection).state).toEqual({
      phase: 'idle',
    });
  });

  it('is not started twice, nor stopped or readied out of time', () => {
    expect(transition(running, cube('start', 2_000), external).state).toBe(running);
    expect(transition(running, cube('ready', 2_000), external).state).toBe(running);
    expect(transition(running, cube('unready', 2_000), external).state).toBe(running);
    const idle: TimerState = { phase: 'idle' };
    expect(transition(idle, cube('stop', 2_000, 10), external)).toEqual({ state: idle });
  });

  it('ends as a DNF past 17 s of inspection', () => {
    const { results } = run(
      [cube('ready', 0), { type: 'tick', at: 17_001 }],
      initialTimerState,
      withInspection,
    );
    expect(results[0]).toMatchObject({ finishedMs: 0, penalty: 'dnf' });
  });

  it('can be started by hand, and still stop itself', () => {
    const byHand: TimerConfiguration = { holdMs: 300, external: null };
    const { results } = run(
      [
        cube('ready', 0),
        { type: 'press', at: 100 },
        { type: 'tick', at: 500 },
        { type: 'release', at: 1_000 },
        cube('stop', 9_000),
      ],
      initialTimerState,
      byHand,
    );
    expect(results).toEqual([{ state: { phase: 'idle' }, finishedMs: 8_000, penalty: 'none' }]);
  });
});
