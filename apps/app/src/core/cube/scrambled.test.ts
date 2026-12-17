import { describe, expect, it } from 'vitest';

import { lastTurnOf, scrambledBefore } from './scrambled';
import { applied, inverted, parseMoves, SOLVED } from './state';

const moves = (text: string) => parseMoves(text)!;

describe('the last turn', () => {
  it('is any of any face', () => {
    for (const [left, turn] of [
      ['U', "U'"],
      ["R'", 'R'],
      ['B2', 'B2'],
    ] as const) {
      expect(lastTurnOf(applied(SOLVED, moves(left)))).toBe(turn);
    }
  });

  it('is none when solved, or farther', () => {
    expect(lastTurnOf(SOLVED)).toBeNull();
    expect(lastTurnOf(applied(SOLVED, moves('U R')))).toBeNull();
  });
});

describe('where a solve began', () => {
  const scramble = "R U2 F' L2 D";
  const solution = inverted(moves(scramble));
  const start = applied(SOLVED, moves(scramble));

  it('is told by its turns when it ended solved, whatever the scramble says', () => {
    for (const text of [scramble, '', 'nonsense', 'U R F']) {
      expect(scrambledBefore(solution, text)).toBe(start);
    }
  });

  it('is told by the scramble when a turn was missing', () => {
    expect(scrambledBefore(solution.slice(0, -1), scramble)).toBe(start);
  });
});
