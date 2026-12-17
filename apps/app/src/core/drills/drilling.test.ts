import { describe, expect, it } from 'vitest';

import { caseNamed, setupOf } from '../cube/cases';
import { toHands } from '../cube/moves';
import { applied, inverted, parseMoves, SOLVED, turned, type Move } from '../cube/state';
import {
  beginDrill,
  drillSignal,
  giveUpDrill,
  MOST_WRONG,
  REST_MS,
  restDrill,
  type DrillEffect,
  type DrillGoal,
  type DrillState,
  type DrillStep,
} from './drilling';

const moves = (text: string) => parseMoves(text)!;
const PLL = caseNamed('PLL T')!;
const WAY = toHands(setupOf(PLL), 'U');
const SOLUTION = toHands(PLL.algorithm, 'U');
const GOAL: DrillGoal = { kind: 'pll', cross: 'U', facelets: applied(SOLVED, WAY) };
const CROSS_WAY = moves("F R U' L D2 B");
const CROSS_GOAL: DrillGoal = { kind: 'cross', cross: 'U', facelets: applied(SOLVED, CROSS_WAY) };

/** Turns the cube of a state, a move each 100 ms, and gathers the effects. */
function turn(
  start: DrillState,
  made: string | readonly Move[],
  { from = 1000, every = 100, clock = true } = {},
) {
  let state = start;
  let at = from;
  const effects: DrillEffect[] = [];
  for (const move of typeof made === 'string' ? moves(made) : made) {
    const facelets = turned(state.facelets!, move);
    const step = drillSignal(
      state,
      { kind: 'move', move, cubeMs: clock ? at + 50_000 : null, heardAt: at, facelets },
      at,
    );
    state = step.state;
    effects.push(...step.effects);
    at += every;
  }
  return { state, effects, kinds: effects.map(({ kind }) => kind), at };
}
const jump = (state: DrillState, facelets: string, at = 0): DrillStep =>
  drillSignal(state, { kind: 'jump', facelets }, at);
const begun = (goal = GOAL, way: readonly Move[] = WAY) => beginDrill(SOLVED, goal, way, 0).state;
const ready = (goal = GOAL, way: readonly Move[] = WAY) => turn(begun(goal, way), way).state;
const resultOf = (effects: readonly DrillEffect[]) => {
  const effect = effects.find(({ kind }) => kind === 'done');
  return effect?.kind === 'done' ? effect.result : null;
};
/** When the last turn of the way was heard. */
const readyAt = 1000 + (WAY.length - 1) * 100;

describe('setting up', () => {
  it('follows the way, and is ready at its end', () => {
    const half = turn(begun(), WAY.slice(0, 4));
    expect(half.state.phase).toBe('setting');
    expect(half.state.progress.index).toBe(4);
    expect(half.kinds).toEqual([]);
    const rest = turn(half.state, WAY.slice(4));
    expect(rest.state.phase).toBe('ready');
    expect(rest.state.progress.done).toBe(true);
    expect(rest.kinds).toEqual(['ready']);
  });

  it('begins from wherever the cube is', () => {
    const from = applied(SOLVED, moves('R U F'));
    const way = [...inverted(moves('R U F')), ...WAY];
    const begin = beginDrill(from, GOAL, way, 0);
    expect(begin.state.phase).toBe('setting');
    expect(turn(begin.state, way).kinds).toEqual(['ready']);
  });

  it('is ready at once when the cube is there', () => {
    const { state, effects } = beginDrill(GOAL.facelets, GOAL, [], 500);
    expect(state.phase).toBe('ready');
    expect(effects).toEqual([{ kind: 'ready' }]);
    expect(state.arrival).toEqual({ cubeMs: null, heardAt: 500 });
  });

  it('is ready however it got there', () => {
    const around = [...WAY.slice(0, -1), ...moves('U D'), ...moves("D' U'"), WAY[WAY.length - 1]!];
    expect(turn(begun(), around).kinds).toEqual(['ready']);
    // Another way to the same cube.
    const longer = [...WAY, ...moves("L R L' R'")];
    expect(turn(begun(GOAL, longer), WAY).kinds).toEqual(['ready']);
    expect(turn(begun(), [...toHands(inverted(PLL.algorithm), 'U')]).kinds).toEqual(['ready']);
  });

  it('asks to undo a wrong turn, and is lost with too many', () => {
    const wrong = turn(begun(), 'D');
    expect(wrong.state.progress.undo).toBe("D'");
    const many = moves('R U L D R U L D').slice(0, MOST_WRONG);
    const still = turn(begun(GOAL, moves('B F2')), many);
    expect(still.state.phase).toBe('setting');
    const gone = turn(still.state, 'B');
    expect(gone.kinds).toEqual(['lost']);
    expect(gone.state.phase).toBe('waiting');
    expect(gone.state.goal).toBeNull();
    expect(gone.state.facelets).toBe(applied(SOLVED, [...many, 'B']));
  });

  it('is lost when turns are, unless they led there', () => {
    const half = turn(begun(), WAY.slice(0, 4)).state;
    expect(jump(half, applied(SOLVED, moves('R U'))).effects).toEqual([{ kind: 'lost' }]);
    const there = jump(half, GOAL.facelets, 900);
    expect(there.effects).toEqual([{ kind: 'ready' }]);
    expect(there.state.arrival).toEqual({ cubeMs: null, heardAt: 900 });
  });

  it('waits without a goal, keeping the cube as it is', () => {
    const { state, kinds } = turn(restDrill(SOLVED), 'R U');
    expect(kinds).toEqual([]);
    expect(state.phase).toBe('waiting');
    expect(state.facelets).toBe(applied(SOLVED, moves('R U')));
    expect(jump(state, SOLVED).state.facelets).toBe(SOLVED);
  });
});

describe('a try', () => {
  it('counts looking, from ready to the first turn, and turning', () => {
    const { state, effects, kinds } = turn(ready(), SOLUTION, { from: readyAt + 750, every: 80 });
    expect(kinds).toEqual(['start', 'done']);
    expect(state.phase).toBe('done');
    expect(resultOf(effects)).toEqual({
      timeMs: 750 + (SOLUTION.length - 1) * 80,
      recognitionMs: 750,
      turns: SOLUTION.length,
    });
  });

  it('is the same with times by the device, when the cube tells none', () => {
    const { effects } = turn(ready(), SOLUTION, { from: readyAt + 750, every: 80, clock: false });
    expect(resultOf(effects)!.timeMs).toBe(750 + (SOLUTION.length - 1) * 80);
    expect(resultOf(effects)!.recognitionMs).toBe(750);
  });

  it('of a cross is timed from its first turn', () => {
    const start = ready(CROSS_GOAL, CROSS_WAY);
    const solution = inverted(CROSS_WAY);
    const { effects, kinds, state } = turn(start, solution, { from: 60_000, every: 100 });
    expect(kinds.slice(0, 2)).toEqual(['start', 'done']);
    const made = state.turns.length;
    expect(resultOf(effects)).toEqual({
      timeMs: (made - 1) * 100,
      recognitionMs: null,
      turns: made,
    });
  });

  it('can be of a single turn', () => {
    const goal: DrillGoal = { kind: 'pll', cross: 'U', facelets: turned(SOLVED, 'R') };
    const start = beginDrill(SOLVED, goal, ['R'], 0).state;
    const { effects, kinds } = turn(turn(start, 'R', { from: 0 }).state, "R'", { from: 400 });
    expect(kinds).toEqual(['start', 'done']);
    expect(resultOf(effects)).toEqual({ timeMs: 400, recognitionMs: 400, turns: 1 });
  });

  it('counts quarters of a half turn as one', () => {
    const quarters = SOLUTION.flatMap((move) =>
      move.endsWith('2') ? [move[0]!, move[0]!] : [move],
    );
    const { effects } = turn(ready(), quarters as Move[], { from: readyAt + 500 });
    expect(resultOf(effects)!.turns).toBe(SOLUTION.length);
  });

  it('goes on after a mistake', () => {
    const made = [...moves("F F'"), ...SOLUTION];
    const { kinds } = turn(ready(), made, { from: readyAt + 500 });
    expect(kinds).toEqual(['start', 'done']);
  });

  it('with turns lost ends by the device clock, and says no turns', () => {
    const middle = turn(ready(), SOLUTION.slice(0, 5), { from: readyAt + 500 }).state;
    const gone = jump(middle, applied(GOAL.facelets, SOLUTION.slice(0, 8)), readyAt + 1200);
    expect(gone.effects).toEqual([]);
    expect(gone.state.phase).toBe('executing');
    const { effects } = turn(gone.state, SOLUTION.slice(8), { from: readyAt + 1500 });
    const result = resultOf(effects)!;
    expect(result.turns).toBeNull();
    expect(result.recognitionMs).toBe(500);
    expect(result.timeMs).toBe(1500 + (SOLUTION.length - 9) * 100);
  });

  it('ends when the turns that were lost are the last ones', () => {
    const middle = turn(ready(), SOLUTION.slice(0, 5), { from: readyAt + 500 }).state;
    const { state, effects } = jump(middle, SOLVED, readyAt + 2000);
    expect(state.phase).toBe('done');
    expect(resultOf(effects)).toEqual({ timeMs: 2000, recognitionMs: 500, turns: null });
  });

  it('given up keeps nothing but the cube', () => {
    const middle = turn(ready(), SOLUTION.slice(0, 5)).state;
    expect(giveUpDrill(middle)).toEqual(restDrill(middle.facelets));
  });

  it('is lost when the cube is another before it begins', () => {
    const lost = jump(ready(), SOLVED);
    expect(lost.effects).toEqual([{ kind: 'lost' }]);
    expect(lost.state.phase).toBe('waiting');
    // Said again, the same cube changes nothing.
    expect(jump(ready(), GOAL.facelets).effects).toEqual([]);
    expect(jump(ready(), GOAL.facelets).state.arrival).toEqual(ready().arrival);
  });

  it('hears nothing in how the cube is held or its battery', () => {
    const state = ready();
    const step = drillSignal(state, { kind: 'battery', percent: 80 }, 0);
    expect(step).toEqual({ state, effects: [] });
  });
});

describe('a result', () => {
  const done = () => turn(ready(), SOLUTION, { from: readyAt + 750 });

  it('gives place to the next with any turn, once the hand has stopped', () => {
    const { state, at } = done();
    const end = at - 100;
    const soon = turn(state, 'U', { from: end + REST_MS });
    expect(soon.kinds).toEqual([]);
    expect(soon.state.phase).toBe('done');
    const later = turn(soon.state, "U'", { from: end + REST_MS + 1 });
    expect(later.kinds).toEqual(['next']);
    expect(later.state.phase).toBe('waiting');
    expect(later.state.facelets).toBe(SOLVED);
  });

  it('stays when turns are lost', () => {
    const { state } = done();
    const step = jump(state, applied(SOLVED, moves('R U')), 90_000);
    expect(step.effects).toEqual([]);
    expect(step.state.phase).toBe('done');
    expect(step.state.facelets).toBe(applied(SOLVED, moves('R U')));
  });
});
