import { describe, expect, it } from 'vitest';

import type { Penalty } from '../format/time';

import { ao, measuresFor, mo } from './measures';
import { bestsOf, newRecords, type Bests } from './records';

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

/** Times that go up and down, with a +2 and a DNF now and then. */
const history = (count: number, seed = 1) =>
  Array.from({ length: count }, (_, index) => {
    const penalty: Penalty =
      (index + seed) % 37 === 0 ? 'dnf' : (index + seed) % 23 === 0 ? 'plus2' : 'none';
    return solve(8_000 + (((index + seed) * 7_919) % 9_000), penalty);
  });

describe('bestsOf', () => {
  const measures = [mo(3), ao(5), ao(12)];

  it('finds the same bests one solve at a time as all at once', () => {
    const solves = history(60);
    let known: Bests | null = null;
    for (let count = 0; count <= solves.length; count++) {
      known = bestsOf(solves.slice(0, count), measures, known);
      expect(known).toEqual(bestsOf(solves.slice(0, count), measures));
    }
  });

  it('looks only at the windows that end on what was added', () => {
    const solves = history(40);
    // Bests no list could have: they are kept, so nothing before was looked at again.
    const pretended: Bests = {
      ...bestsOf(solves, measures),
      single: 1,
      windows: new Map([
        ['mo3', 1],
        ['ao5', 1],
        ['ao12', 1],
      ]),
    };
    const after = bestsOf([...solves, solve(9_000)], measures, pretended);
    expect(after.single).toBe(1);
    expect([...after.windows.values()]).toEqual([1, 1, 1]);
  });

  it('finds them again when an earlier solve changed or went away', () => {
    const solves = history(40);
    const known = bestsOf(solves, measures);
    const fastest = known.values.indexOf(known.single);
    const changed = solves.map((each, index) =>
      index === fastest ? { ...each, penalty: 'dnf' as const } : each,
    );
    expect(bestsOf(changed, measures, known)).toEqual(bestsOf(changed, measures));
    const shorter = solves.filter((_, index) => index !== fastest);
    expect(bestsOf(shorter, measures, known)).toEqual(bestsOf(shorter, measures));
  });

  it('looks for a measure it didn’t have from the start', () => {
    const solves = history(40);
    const known = bestsOf(solves, [ao(5)]);
    expect(bestsOf(solves, measures, known)).toEqual(bestsOf(solves, measures));
  });

  it('gives newRecords what it would have found itself', () => {
    const solves = history(80);
    for (let count = 1; count <= solves.length; count++) {
      const list = solves.slice(0, count);
      const before = bestsOf(list.slice(0, -1), measures);
      expect(newRecords(list, measures, before)).toEqual(newRecords(list, measures));
    }
  });
});

describe('a session of 130 thousand solves', () => {
  const solves = history(130_000);
  const measures = measuresFor('333', true);
  const before = bestsOf(solves, measures);

  it('tells the bests the next solve set from the windows that end on it', () => {
    const fastest = [...solves, solve(1_000)];
    expect(names(fastest, measures, before)).toEqual(['single']);
    expect(bestsOf(fastest, measures, before)).toEqual(bestsOf(fastest, measures));
  });

  it('a slow one sets none', () => {
    expect(newRecords([...solves, solve(60_000)], measures, before)).toEqual([]);
  });
});
