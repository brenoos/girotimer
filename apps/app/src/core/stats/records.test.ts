import { describe, expect, it } from 'vitest';

import type { Penalty } from '../format/time';

import { ao, mo } from './measures';
import { newRecords } from './records';

const solve = (timeMs: number, penalty: Penalty = 'none') => ({ timeMs, penalty });
const times = (...list: number[]) => list.map((time) => solve(time));
const names = (...parameters: Parameters<typeof newRecords>) =>
  newRecords(...parameters).map((record) => record.name);

describe('newRecords', () => {
  it('says nothing about the first solve of a session', () => {
    expect(newRecords([], [ao(5)])).toEqual([]);
    expect(newRecords(times(9000), [ao(5)])).toEqual([]);
  });

  it('a faster single is a record; an equal one is not', () => {
    expect(newRecords(times(12000, 9870), [])).toEqual([{ name: 'single', value: 9870 }]);
    expect(newRecords(times(12000, 12000), [])).toEqual([]);
    expect(newRecords(times(9000, 12000), [])).toEqual([]);
  });

  it('counts the +2, and never a DNF', () => {
    expect(names([solve(10000), solve(9000, 'plus2')], [])).toEqual([]);
    expect(names([solve(12000), solve(9000, 'plus2')], [])).toEqual(['single']);
    expect(names([solve(12000), solve(9000, 'dnf')], [])).toEqual([]);
  });

  it('a time after nothing but DNFs beats no one', () => {
    expect(names([solve(9000, 'dnf'), solve(12000)], [])).toEqual([]);
  });

  it('the first average is not news, the first better one is', () => {
    const first = times(10000, 11000, 12000, 13000, 14000);
    expect(names(first, [ao(5)])).toEqual([]);
    // 11, 12, 13 (10.5 and 14 are dropped): the same 12.00, not better.
    expect(newRecords([...first, solve(10500)], [ao(5)])).toEqual([]);
    // 12, 13, 10.5 (the other 10.5 and 14 are dropped).
    expect(newRecords([...first, solve(10500), solve(10500)], [ao(5)])).toEqual([
      { name: 'ao5', value: (12000 + 13000 + 10500) / 3 },
    ]);
  });

  it('reports every best the same solve sets, single first', () => {
    const solves = times(12000, 12000, 12000, 12000, 12000, 12000, 9000, 9000, 8000);
    expect(names(solves, [mo(3), ao(5)])).toEqual(['single', 'mo3', 'ao5']);
  });

  it('a DNF average is never a best, nor one to beat', () => {
    const broken = [solve(10000, 'dnf'), solve(10000, 'dnf'), ...times(10000, 10000, 10000)];
    expect(names([...broken, solve(11000, 'dnf')], [ao(5)])).toEqual([]);
    expect(names([...broken, solve(9000)], [ao(5)])).toEqual(['single']);
  });
});
