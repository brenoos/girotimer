import { describe, expect, it } from 'vitest';

import type { Penalty } from '../format/time';
import { ao } from './measures';
import { placeOf, singleMarks } from './marks';

const solve = (id: string, timeMs: number, penalty: Penalty = 'none') => ({ id, timeMs, penalty });

describe('singleMarks', () => {
  it('marks only the best before there are five solves', () => {
    expect(singleMarks([solve('a', 9000), solve('b', 12000)])).toEqual({ best: 'a' });
  });

  it('marks the worst from five solves on, never a DNF', () => {
    const solves = [
      solve('a', 9000),
      solve('b', 12000),
      solve('c', 10000),
      solve('d', 8000, 'dnf'),
      solve('e', 11000),
    ];
    expect(singleMarks(solves)).toEqual({ best: 'a', worst: 'b' });
  });

  it('counts a +2 in the time', () => {
    const solves = [
      solve('a', 9000, 'plus2'),
      solve('b', 10000),
      solve('c', 10500),
      solve('d', 10600),
      solve('e', 10700),
    ];
    expect(singleMarks(solves)).toEqual({ best: 'b', worst: 'a' });
  });
});

describe('placeOf', () => {
  const solves = [
    solve('a', 15000),
    solve('b', 9000),
    solve('c', 10000),
    solve('d', 11000),
    solve('e', 10500),
    solve('f', 10200),
    solve('g', 30000),
  ];

  it('says when a solve is the best and part of the best ao5', () => {
    expect(placeOf(solves, 'b', ao(5))).toEqual({ mark: 'best', inBest: 'ao5' });
  });

  it('says the worst, outside the best ao5', () => {
    expect(placeOf(solves, 'g', ao(5))).toEqual({ mark: 'worst', inBest: null });
  });

  it('says nothing of a solve before there is an average', () => {
    expect(placeOf(solves.slice(0, 3), 'c', ao(5))).toEqual({ mark: null, inBest: null });
  });
});
