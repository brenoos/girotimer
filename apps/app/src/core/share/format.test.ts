import { describe, expect, it } from 'vitest';

import { shareAverageText, shareSolveText, type ShareSolve } from './format';

const solve = (timeMs: number, scramble = 'R U'): ShareSolve => ({
  timeMs,
  penalty: 'none',
  scramble,
});

describe('share text', () => {
  it('formats a single solve', () => {
    expect(shareSolveText({ timeMs: 12_345, penalty: 'plus2', scramble: "R U R'" }, '3x3')).toBe(
      "14.34+ (3x3)\nR U R'",
    );
  });

  it('formats an ao5 with trimmed results in parentheses', () => {
    const text = shareAverageText(
      [
        solve(43_380, 'A'),
        solve(73_940, 'B'),
        solve(44_540, 'C'),
        solve(47_570, 'D'),
        solve(53_440, 'E'),
      ],
      '3x3',
    );
    expect(text).toBe(
      [
        'ao5: 48.52 (3x3)',
        '(43.38) (1:13.94) 44.54 47.57 53.44',
        '',
        '1. (43.38)  A',
        '2. (1:13.94)  B',
        '3. 44.54  C',
        '4. 47.57  D',
        '5. 53.44  E',
      ].join('\n'),
    );
  });

  it('shows DNF results and a DNF average', () => {
    const dnf = (scramble: string): ShareSolve => ({ timeMs: 1000, penalty: 'dnf', scramble });
    const text = shareAverageText(
      [solve(10_000), dnf('x'), dnf('y'), solve(9_000), solve(11_000)],
      '2x2',
    );
    expect(text.split('\n')[0]).toBe('ao5: DNF (2x2)');
    expect(text.split('\n')[1]).toBe('10.00 DNF (DNF) (9.00) 11.00');
  });

  it('formats a mean of 3 without trimming', () => {
    const text = shareAverageText([solve(60_000), solve(62_000), solve(64_000)], '6x6', 2, 'mean');
    expect(text.split('\n').slice(0, 2)).toEqual(['mo3: 1:02.00 (6x6)', '1:00.00 1:02.00 1:04.00']);
  });
});
