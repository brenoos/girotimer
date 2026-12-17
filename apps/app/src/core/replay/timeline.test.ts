import { describe, expect, it } from 'vitest';

import { handsFacelets } from '../cube/moves';
import { applied, FACES, inverted, SOLVED } from '../cube/state';
import type { TimedMove } from '../cube/types';
import { movesFrom, SAMPLE_SCRAMBLE, sampleSolve, sampleTurns, solveFrom } from './sample';
import {
  endOf,
  positionAt,
  positionOf,
  positionOfStep,
  replayOf,
  START,
  stepAt,
  turnsBetween,
  type Replay,
} from './timeline';
import {
  RIBBON_STEP,
  ribbonOffset,
  ribbonWidth,
  ribbonWindow,
  trackPosition,
  trackX,
} from './track';

const replay = replayOf(sampleSolve(), SAMPLE_SCRAMBLE)!;
/** A solve that isn't CFOP: a few turns and no steps. */
const loose = (turns: readonly TimedMove[], scramble: string): Replay =>
  replayOf(solveFrom(turns, scramble), scramble)!;

describe('the replay of a solve', () => {
  it('names the turns as the hands make them, with the cross at the bottom', () => {
    expect(replay.cross).toBe('U');
    expect(replay.moves.slice(0, 6).join(' ')).toBe("F' U' B2 R D F'");
  });

  it('goes from the scramble, as it is held, to the solved cube', () => {
    const scrambled = applied(SOLVED, movesFrom(SAMPLE_SCRAMBLE));
    expect(replay.stateAt(0)).toBe(handsFacelets(scrambled, 'U'));
    expect(replay.stateAt(replay.moves.length)).toBe(SOLVED);
    // With the cross done, its four edges are at the bottom.
    const cross = replay.stateAt(6);
    expect([28, 30, 32, 34].map((index) => cross[index]).join('')).toBe('DDDD');
  });

  it('tells the same cube in any order it is asked', () => {
    const fresh = replayOf(sampleSolve(), SAMPLE_SCRAMBLE)!;
    expect(fresh.stateAt(40)).toBe(applied(fresh.stateAt(0), fresh.moves.slice(0, 40)));
    expect(fresh.stateAt(7)).toBe(applied(fresh.stateAt(0), fresh.moves.slice(0, 7)));
    expect(fresh.stateAt(-3)).toBe(fresh.stateAt(0));
    expect(fresh.stateAt(900)).toBe(SOLVED);
  });

  it('holds a solve without a cross white up and green in front', () => {
    const turns = [{ move: 'R', at: 0 }] as const;
    const single = loose(turns, "R'");
    expect(single.cross).toBeNull();
    expect(single.steps).toEqual([]);
    expect(single.moves).toEqual(['R']);
    expect(single.stateAt(0)).toBe(applied(SOLVED, ["R'"]));
    expect(single.stateAt(1)).toBe(SOLVED);
  });

  it('follows every face of the cross into the hands', () => {
    for (const face of FACES) {
      const solve = sampleSolve();
      const held = replayOf({ ...solve, analysis: { ...solve.analysis, cross: face } }, '')!;
      expect(held.stateAt(held.moves.length)).toBe(SOLVED);
      expect(held.stateAt(0)).toBe(
        handsFacelets(applied(SOLVED, movesFrom(SAMPLE_SCRAMBLE)), face),
      );
    }
  });

  it('reads the beginning from the turns when the solve has steps', () => {
    const odd = replayOf(sampleSolve(), "not a scramble Uw'")!;
    expect(odd.stateAt(0)).toBe(replay.stateAt(0));
  });

  it('is nothing without turns, or without a way to know the scramble', () => {
    const empty = { version: 1, cross: null, steps: [], turns: 0, duration: 0 };
    expect(replayOf({ version: 1, device: 'gan', moves: [], analysis: empty }, 'R')).toBeNull();
    const unfinished = solveFrom([{ move: 'R', at: 0 }], 'U F');
    expect(replayOf(unfinished, 'Rw U')).toBeNull();
    expect(replayOf(unfinished, 'U F')).not.toBeNull();
  });

  it('keeps the times within the duration the analysis went by', () => {
    const turns = sampleTurns().map((turn) => ({ ...turn, at: turn.at + 40 }));
    const late = replayOf(solveFrom(turns, SAMPLE_SCRAMBLE, 10_300), SAMPLE_SCRAMBLE)!;
    expect(late.duration).toBe(10_300);
    expect(late.times[late.times.length - 1]).toBe(10_300);
    expect(Math.max(...late.times)).toBe(10_300);
    const early = replayOf(solveFrom(sampleTurns(), SAMPLE_SCRAMBLE, 10_600), SAMPLE_SCRAMBLE)!;
    expect(early.times[early.times.length - 1]).toBe(10_600);
    expect(early.steps[6]!.end).toBe(10_600);
  });

  it('has the steps one after the other, to the end', () => {
    expect(replay.steps.map(({ start, end }) => [start, end])).toEqual([
      [0, 1120],
      [1120, 2440],
      [2440, 3960],
      [3960, 5560],
      [5560, 6710],
      [6710, 8060],
      [8060, 10480],
    ]);
  });
});

describe('a position', () => {
  it('counts the turns made by a moment, that very one included', () => {
    expect(positionAt(replay, 1119).made).toBe(5);
    expect(positionAt(replay, 1120)).toEqual({ moment: 1120, made: 6 });
    expect(positionAt(replay, 1499).made).toBe(6);
    expect(positionAt(replay, 1500).made).toBe(7);
  });

  it('shows the scramble at 0, before the turn that starts the time', () => {
    expect(positionAt(replay, 0)).toEqual(START);
    expect(positionAt(replay, -5)).toEqual(START);
    expect(positionAt(replay, 1).made).toBe(1);
  });

  it('ends on the last turn', () => {
    expect(positionAt(replay, 99_999)).toEqual({ moment: 10_480, made: 55 });
    expect(endOf(replay)).toEqual({ moment: 10_480, made: 55 });
  });

  it('goes turn by turn, and stops at the ends', () => {
    expect(positionOf(replay, 0)).toEqual(START);
    expect(positionOf(replay, 1)).toEqual({ moment: 0, made: 1 });
    expect(positionOf(replay, 6)).toEqual({ moment: 1120, made: 6 });
    expect(positionOf(replay, -1)).toEqual(START);
    expect(positionOf(replay, 56)).toEqual(endOf(replay));
  });

  it('of a step is the cube as the one before left it', () => {
    expect(positionOfStep(replay.steps[0]!)).toEqual(START);
    expect(positionOfStep(replay.steps[5]!)).toEqual({ moment: 6710, made: 38 });
    expect(positionOf(replay, 38)).toEqual(positionOfStep(replay.steps[5]!));
  });

  it('is in the step of the turn to come, and at the end in the last one with turns', () => {
    const at = (made: number) => stepAt(replay, made)?.id;
    expect([0, 5, 6, 37, 38, 54, 55].map(at)).toEqual([
      'cross',
      'cross',
      'pair1',
      'pair4',
      'oll',
      'pll',
      'pll',
    ]);
    const skipped = replay.steps.map((step) =>
      step.id === 'pll' ? { ...step, from: 55, to: 55 } : step,
    );
    const oll = skipped.map((step) => (step.id === 'oll' ? { ...step, to: 55 } : step));
    expect(stepAt({ ...replay, steps: oll }, 55)?.id).toBe('oll');
    expect(stepAt({ ...replay, steps: [] }, 3)).toBeNull();
  });

  it('of a turn alone, in no time, is before it or after it', () => {
    const single = loose([{ move: 'R', at: 0 }], "R'");
    expect(single.duration).toBe(0);
    expect(positionOf(single, 1)).toEqual({ moment: 0, made: 1 });
    expect(endOf(single).made).toBe(1);
    expect(trackX(single, START, 300)).toBe(0);
    expect(trackX(single, endOf(single), 300)).toBe(300);
    expect(trackPosition(single, 149, 300)).toEqual(START);
    expect(trackPosition(single, 151, 300)).toEqual(endOf(single));
  });
});

describe('from one position to another', () => {
  it('turns one step forward, and shows anything else at once', () => {
    expect(turnsBetween(4, 5, false)).toEqual([4]);
    expect(turnsBetween(4, 4, false)).toEqual([]);
    expect(turnsBetween(4, 6, false)).toBeNull();
    expect(turnsBetween(5, 4, false)).toBeNull();
  });

  it('turns the few that come together while it plays', () => {
    expect(turnsBetween(4, 7, true)).toEqual([4, 5, 6]);
    expect(turnsBetween(4, 8, true)).toBeNull();
    expect(turnsBetween(4, 3, true)).toBeNull();
  });
});

describe('the plain track', () => {
  it('goes from one end to the other, and back to the same moment', () => {
    expect(trackX(replay, START, 342)).toBe(0);
    expect(trackX(replay, endOf(replay), 342)).toBe(342);
    expect(trackX(replay, positionAt(replay, 5240), 342)).toBe(171);
    expect(trackPosition(replay, 171, 342)).toEqual(positionAt(replay, 5240));
    expect(trackPosition(replay, -20, 342)).toEqual(START);
    expect(trackPosition(replay, 999, 342)).toEqual(endOf(replay));
    expect(trackPosition(replay, 10, 0)).toEqual(START);
  });
});

describe('the ribbon', () => {
  it('has the last turn made in the middle, and the first one before any', () => {
    expect(ribbonOffset(0)).toBe(0);
    expect(Object.is(ribbonOffset(1), 0)).toBe(true);
    expect(ribbonOffset(2)).toBe(-RIBBON_STEP);
    expect(ribbonOffset(22)).toBe(-21 * RIBBON_STEP);
  });

  it('is as wide as whole turns at each side of the middle one', () => {
    expect(ribbonWidth(342)).toBe(6 * 48 + 44);
    expect(ribbonWidth(332)).toBe(332);
    expect(ribbonWidth(331)).toBe(4 * 48 + 44);
    expect(ribbonWidth(40)).toBe(40);
    expect(ribbonWidth(0)).toBe(0);
  });

  it('draws only what can be seen, however many there are', () => {
    const { first, end } = ribbonWindow(2000, 1000, 342);
    expect(first).toBeLessThan(999 - 342 / 2 / RIBBON_STEP - 1);
    expect(end).toBeGreaterThan(999 + 342 / 2 / RIBBON_STEP + 1);
    expect(end - first).toBeLessThan(20);
    expect(ribbonWindow(2000, 0, 342).first).toBe(0);
    expect(ribbonWindow(2000, 2000, 342).end).toBe(2000);
    expect(ribbonWindow(1, 0, 342)).toEqual({ first: 0, end: 1 });
  });
});

describe('turns undone', () => {
  it('the sample is really solved by its turns', () => {
    const turns = sampleTurns().map(({ move }) => move);
    expect(applied(SOLVED, inverted(turns))).toBe(applied(SOLVED, movesFrom(SAMPLE_SCRAMBLE)));
  });
});
