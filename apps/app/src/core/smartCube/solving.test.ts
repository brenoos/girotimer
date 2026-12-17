import { describe, expect, it } from 'vitest';

import { applied, inverted, parseMoves, SOLVED, turned, type Move } from '../cube/state';
import { analyze } from '../cube/analysis';
import { readMovesJson, toMovesJson } from '../cube/moves';
import { SAMPLE_SCRAMBLE, sampleSolve, sampleTurns } from '../replay/sample';
import { replayOf } from '../replay/timeline';
import {
  beginCube,
  cubeSignal,
  dropCube,
  isOneTurnAway,
  solveMoves,
  startByHand,
  stopByHand,
  THERE_AND_BACK_MS,
  type CubeEffect,
  type CubeOptions,
  type CubeState,
} from './solving';

const moves = (text: string) => parseMoves(text)!;
const SCRAMBLE = moves("R U2 F' L2 D");
const OPTIONS: CubeOptions = { startOnTurn: true, skipByTurning: true };

/** Turns the cube of a state, a move each 100 ms, and gathers the effects. */
function turn(
  start: CubeState,
  text: string | readonly Move[],
  { options = OPTIONS, from = 1000, every = 100, clock = true } = {},
) {
  let state = start;
  let at = from;
  const effects: CubeEffect[] = [];
  for (const move of typeof text === 'string' ? moves(text) : text) {
    const facelets = turned(state.facelets!, move);
    const cubeMs = clock ? at + 77_000 : null;
    const step = cubeSignal(
      state,
      { kind: 'move', move, cubeMs, heardAt: at, facelets },
      options,
      at,
    );
    state = step.state;
    effects.push(...step.effects);
    at += every;
  }
  return { state, effects, kinds: effects.map(({ kind }) => kind), at };
}

const jump = (state: CubeState, facelets: string, at = 0) =>
  cubeSignal(state, { kind: 'jump', facelets }, OPTIONS, at);
const begun = (scramble: readonly Move[] = SCRAMBLE) => beginCube(SOLVED, scramble).state;
const scrambled = () => turn(begun(), SCRAMBLE).state;
const result = (effects: CubeEffect[]) => {
  const stop = effects.find((effect) => effect.kind === 'stop');
  return stop?.kind === 'stop' ? stop.result : null;
};

describe('where a cube is to begin with', () => {
  it('waits for the cube, and for the scramble', () => {
    expect(beginCube(null, SCRAMBLE).state.phase).toBe('waiting');
    expect(beginCube(SOLVED, []).state.phase).toBe('waiting');
  });

  it('is at the start when solved', () => {
    const { state, effects } = beginCube(SOLVED, SCRAMBLE);
    expect(state).toMatchObject({ phase: 'scrambling', made: [], progress: { index: 0 } });
    expect(effects).toEqual([]);
  });

  it('is found half way, in the middle of a half turn too', () => {
    expect(beginCube(applied(SOLVED, moves('R')), SCRAMBLE).state.progress.index).toBe(1);
    for (const text of ['R U', "R U'"]) {
      const { state } = beginCube(applied(SOLVED, moves(text)), SCRAMBLE);
      expect(state.progress).toMatchObject({ index: 1, half: true, undo: null });
    }
  });

  it('is ready when already scrambled', () => {
    const { state, effects } = beginCube(applied(SOLVED, SCRAMBLE), SCRAMBLE);
    expect(state.phase).toBe('ready');
    expect(effects).toEqual([{ kind: 'ready' }]);
  });

  it('has to be solved first when it is anywhere else', () => {
    expect(beginCube(applied(SOLVED, moves('B')), SCRAMBLE).state.phase).toBe('unsolved');
  });
});

describe('scrambling', () => {
  it('gets ready at the last turn, and says so once', () => {
    const { state, kinds } = turn(begun(), SCRAMBLE);
    expect(state.phase).toBe('ready');
    expect(kinds).toEqual(['ready']);
  });

  it('takes a half turn as two quarters', () => {
    expect(turn(begun(), "R U U F' L L D").state.phase).toBe('ready');
  });

  it('says what undoes a wrong turn', () => {
    const { state } = turn(begun(), 'R B');
    expect(state.progress).toMatchObject({ index: 1, undo: "B'", wrong: 1 });
    expect(turn(state, "B'").state.progress).toMatchObject({ index: 1, undo: null });
  });

  it('is ready however the cube got there', () => {
    const { state } = turn(begun(), "B R' U");
    const { state: ready, effects } = jump(state, applied(SOLVED, SCRAMBLE));
    expect(ready.phase).toBe('ready');
    expect(effects).toEqual([{ kind: 'ready' }]);
  });

  it('starts over when the cube is solved along the way', () => {
    const { state } = turn(begun(), "R U U'");
    expect(turn(state, "R'").state).toMatchObject({ made: [], progress: { index: 0, undo: null } });
  });

  it('keeps going when the cube says where it is', () => {
    const { state } = turn(begun(), 'R U');
    const { state: after } = jump(state, applied(SOLVED, moves('R U2')));
    expect(after).toMatchObject({ phase: 'scrambling', progress: { index: 2 } });
  });

  it('asks for a solved cube when it jumps off the way, until it is back', () => {
    const { state } = jump(begun(), applied(SOLVED, moves('B')));
    expect(state.phase).toBe('unsolved');
    const { state: solved } = turn(state, "B'");
    expect(solved).toMatchObject({ phase: 'scrambling', made: [] });
  });

  it('loses being ready when it jumps', () => {
    const { state, effects } = jump(scrambled(), SOLVED);
    expect(state.phase).toBe('scrambling');
    expect(effects).toEqual([{ kind: 'unready' }]);
  });
});

describe('asking for another scramble', () => {
  it('is a face there and back', () => {
    for (const text of ["B B'", "D' D"]) {
      const { state, kinds } = turn(begun(), text);
      expect(kinds).toEqual(['skip']);
      expect(state).toMatchObject({ phase: 'scrambling', made: [] });
    }
  });

  it('only with that on', () => {
    const { kinds } = turn(begun(), "B B'", { options: { ...OPTIONS, skipByTurning: false } });
    expect(kinds).toEqual([]);
  });

  it('only when quick', () => {
    expect(turn(begun(), "B B'", { every: THERE_AND_BACK_MS }).kinds).toEqual(['skip']);
    expect(turn(begun(), "B B'", { every: THERE_AND_BACK_MS + 1 }).kinds).toEqual([]);
  });

  it('only from a solved cube', () => {
    const { state } = turn(begun(), 'R');
    expect(turn(state, "B B'").kinds).toEqual([]);
    // A turn undone much later, with others in between, is a mistake mended.
    expect(turn(begun(), "R B B' R'").kinds).toEqual([]);
  });
});

describe('solving', () => {
  const solution = inverted(SCRAMBLE);

  it('starts at the first turn and stops at the last', () => {
    const { state, effects, kinds } = turn(scrambled(), solution);
    expect(kinds).toEqual(['start', 'stop']);
    expect(result(effects)).toMatchObject({
      ms: 400,
      penalty: 'none',
      oneLeft: false,
      complete: true,
      turns: solution.map((move, index) => ({ move, at: index * 100 })),
    });
    expect(state).toMatchObject({ phase: 'waiting', facelets: SOLVED, turns: [] });
  });

  it('waits for the next scramble before following again', () => {
    const { state } = turn(scrambled(), solution);
    const { state: after, kinds } = turn(state, 'B');
    expect(kinds).toEqual([]);
    expect(after).toMatchObject({ phase: 'waiting', facelets: turned(SOLVED, 'B') });
  });

  it('stopped by hand a turn away is a +2', () => {
    const { state, at } = turn(scrambled(), solution.slice(0, -1));
    const { effects, state: after } = stopByHand(state, at);
    expect(result(effects)).toMatchObject({ penalty: 'plus2', oneLeft: true });
    expect(after.phase).toBe('waiting');
  });

  it('stopped by hand further away is a DNF', () => {
    const { state, at } = turn(scrambled(), solution.slice(0, -2));
    const { effects } = stopByHand(state, at);
    expect(result(effects)).toMatchObject({ penalty: 'dnf', oneLeft: false });
  });

  it('started by hand, its time is since then', () => {
    const options = { ...OPTIONS, startOnTurn: false };
    const ready = turn(begun(), SCRAMBLE, { options }).state;
    const { effects, kinds } = turn(startByHand(ready, 500), solution, { options });
    expect(kinds).toEqual(['stop']);
    expect(result(effects)).toMatchObject({ ms: 900, penalty: 'none', byHand: true });
    expect(startByHand(begun(), 500).phase).toBe('scrambling');
  });

  it('turned before the hand starts it, it is not scrambled any more', () => {
    const options = { ...OPTIONS, startOnTurn: false };
    const ready = turn(begun(), SCRAMBLE, { options }).state;
    const { state, kinds } = turn(ready, 'B', { options });
    expect(kinds).toEqual(['unready']);
    expect(state).toMatchObject({ phase: 'scrambling', progress: { undo: "B'" } });
    expect(turn(state, "B'", { options }).kinds).toEqual(['ready']);
  });

  it('with turns lost, keeps the time and not the turns', () => {
    const { state } = turn(scrambled(), solution.slice(0, 2), { from: 1000 });
    const left = solution.slice(3);
    const lost = jump(state, applied(applied(SOLVED, SCRAMBLE), solution.slice(0, 3)), 1300);
    expect(lost).toMatchObject({ state: { phase: 'solving', broken: true }, effects: [] });
    const { effects } = turn(lost.state, left, { from: 1400 });
    const done = result(effects)!;
    expect(done).toMatchObject({ ms: 500, penalty: 'none', complete: false });
    expect(solveMoves(SCRAMBLE, done, 'gan')).toBeNull();
  });

  it('ends when the turns lost were the last ones', () => {
    const { state } = turn(scrambled(), solution.slice(0, 3), { from: 1000 });
    const { effects } = jump(state, SOLVED, 2500);
    expect(result(effects)).toMatchObject({ ms: 1500, penalty: 'none', complete: false });
  });

  it('is forgotten when given up', () => {
    const { state } = turn(scrambled(), solution.slice(0, 1));
    const given = dropCube(state);
    expect(given).toMatchObject({ phase: 'scrambling', turns: [], startedAt: null });
    expect(given.progress.index).toBe(4);
  });

  it('given up just after it ended, it can be scrambled again', () => {
    const { state } = turn(scrambled(), solution);
    const after = dropCube(state);
    expect(after).toMatchObject({ phase: 'scrambling', scramble: SCRAMBLE });
    expect(turn(after, SCRAMBLE).kinds).toEqual(['ready']);
  });

  it('is not stored with more turns than can be read back', () => {
    const turns = Array.from({ length: 2001 }, (_, index) => ({
      move: (index % 2 ? 'R' : 'U') as Move,
      at: index,
    }));
    const long = { ms: 1, penalty: 'none', byHand: false, oneLeft: false, complete: true } as const;
    expect(solveMoves(SCRAMBLE, { ...long, turns }, 'gan')).toBeNull();
    expect(solveMoves(SCRAMBLE, { ...long, turns: turns.slice(1) }, 'gan')).not.toBeNull();
  });

  it('has a scramble of a single turn', () => {
    const { state } = turn(begun(moves('R')), 'R');
    expect(turn(state, "R'").kinds).toEqual(['start', 'stop']);
  });

  it('ignores what is not a turn', () => {
    const state = scrambled();
    const step = cubeSignal(state, { kind: 'battery', percent: 3 }, OPTIONS, 0);
    expect(step).toEqual({ state, effects: [] });
  });

  it('is stored with its turns and what it was made of', () => {
    const { effects } = turn(scrambled(), solution);
    const stored = solveMoves(SCRAMBLE, result(effects)!, 'qiyi')!;
    expect(stored).toMatchObject({ version: 1, device: 'qiyi', analysis: { duration: 400 } });
    expect(stored.moves).toHaveLength(solution.length);
  });
});

describe('stored with a turn missing (+2)', () => {
  const whole = sampleTurns();
  const turns = whole.slice(0, -1);
  const scramble = moves(SAMPLE_SCRAMBLE);
  const result = {
    ms: 10_000,
    penalty: 'plus2',
    byHand: true,
    oneLeft: true,
    complete: true,
    turns,
  } as const;
  const stored = solveMoves(scramble, { ...result, turns: [...turns] }, 'gan')!;

  it('has its stages, up to the last turn made', () => {
    const { steps, duration } = stored.analysis;
    expect(steps.map(({ id }) => id)).toHaveLength(7);
    expect(steps[6]).toMatchObject({ case: 'PLL Aa', to: turns.length });
    const total = steps.reduce((sum, step) => sum + step.recognition + step.execution, 0);
    expect(total).toBe(duration);
    expect(duration).toBe(turns[turns.length - 1]!.at);
    const full = analyze(applied(SOLVED, scramble), whole);
    expect(steps.slice(0, 6)).toEqual(full.steps.slice(0, 6));
  });

  it('is read back the same, and replayed from its scramble', () => {
    const read = readMovesJson(toMovesJson(stored), SAMPLE_SCRAMBLE)!;
    expect(read).toEqual(stored);
    const replay = replayOf(read, SAMPLE_SCRAMBLE)!;
    const end = replay.stateAt(turns.length);
    expect(end).not.toBe(SOLVED);
    expect(replay.stateAt(0)).toBe(replayOf(sampleSolve(), SAMPLE_SCRAMBLE)!.stateAt(0));
  });

  it('further away, has none', () => {
    const far = solveMoves(scramble, { ...result, turns: turns.slice(0, -6) }, 'gan')!;
    expect(far.analysis.steps).toEqual([]);
  });
});

describe('a turn away', () => {
  it('is any one face, any way', () => {
    for (const text of ['U', "R'", 'B2']) {
      expect(isOneTurnAway(applied(SOLVED, moves(text)))).toBe(true);
    }
    expect(isOneTurnAway(applied(SOLVED, moves('U R')))).toBe(false);
    expect(isOneTurnAway(SOLVED)).toBe(false);
  });
});
