import { describe, expect, it } from 'vitest';

import { groupByDay } from './days';

const at = (day: number, hour = 12, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();
const now = at(30, 14);
const solve = (id: string, createdAt: number) => ({ id, createdAt });
const headings = (...times: number[]) =>
  groupByDay(
    times.map((time, index) => solve(`${index}`, time)),
    now,
  ).flatMap((item) => (item.kind === 'day' ? [item] : []));

describe('groupByDay', () => {
  it('has nothing to say about nothing', () => {
    expect(groupByDay([], now)).toEqual([]);
  });

  it('puts one heading before each day, with its count', () => {
    const items = groupByDay(
      [solve('a', at(30, 13)), solve('b', at(30, 9)), solve('c', at(28))],
      now,
    );
    expect(items.map((item) => item.key)).toEqual([
      `day-${new Date(2026, 10, 30).getTime()}`,
      'a',
      'b',
      `day-${new Date(2026, 10, 28).getTime()}`,
      'c',
    ]);
    expect(headings(at(30, 13), at(30, 9), at(28)).map(({ count }) => count)).toEqual([2, 1]);
  });

  it('names near days by word and far ones by date', () => {
    const kinds = headings(at(30), at(29), at(28), at(24), at(23), at(1)).map(
      ({ name }) => name.kind,
    );
    expect(kinds).toEqual(['today', 'yesterday', 'weekday', 'weekday', 'date', 'date']);
  });

  it('splits at midnight, not at 24 hours', () => {
    const kinds = headings(at(30, 0, 1), at(29, 23, 59)).map(({ name }) => name.kind);
    expect(kinds).toEqual(['today', 'yesterday']);
  });

  it('a solve from a clock ahead of this one gets a date', () => {
    expect(headings(new Date(2026, 11, 2).getTime())[0]!.name.kind).toBe('date');
  });

  it('works oldest first too', () => {
    const items = groupByDay([solve('old', at(28)), solve('new', at(30))], now);
    expect(items.map((item) => item.kind)).toEqual(['day', 'solve', 'day', 'solve']);
  });
});
