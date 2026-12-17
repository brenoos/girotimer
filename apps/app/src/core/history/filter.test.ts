import { describe, expect, it } from 'vitest';

import { DEFAULT_QUERY, filterSolves, isRefined, type HistorySolve } from './filter';

type Row = HistorySolve & { id: string };
const row = (id: string, timeMs: number, extra: Partial<Row> = {}): Row => ({
  id,
  timeMs,
  penalty: 'none',
  comment: null,
  createdAt: Number(id.slice(1)),
  ...extra,
});

const solves: Row[] = [
  row('s1', 12_340),
  row('s2', 9_870, { penalty: 'plus2' }),
  row('s3', 12_800, { comment: 'Pausa na Cruz' }),
  row('s4', 8_000, { penalty: 'dnf' }),
  row('s5', 61_200, { comment: 'lockup' }),
];
const ids = (rows: Row[]) => rows.map((solve) => solve.id);

describe('filterSolves', () => {
  it('lists newest first by default', () => {
    expect(ids(filterSolves(solves, DEFAULT_QUERY, 2))).toEqual(['s5', 's4', 's3', 's2', 's1']);
  });

  it('sorts by result, +2 included and DNFs last', () => {
    const fastest = filterSolves(solves, { ...DEFAULT_QUERY, sort: 'fastest' }, 2);
    expect(ids(fastest)).toEqual(['s2', 's1', 's3', 's5', 's4']);
    const slowest = filterSolves(solves, { ...DEFAULT_QUERY, sort: 'slowest' }, 2);
    expect(ids(slowest)).toEqual(['s4', 's5', 's3', 's1', 's2']);
  });

  it('matches the start of the shown time', () => {
    expect(ids(filterSolves(solves, { ...DEFAULT_QUERY, text: '12.' }, 2))).toEqual(['s3', 's1']);
    expect(ids(filterSolves(solves, { ...DEFAULT_QUERY, text: '11,8' }, 2))).toEqual(['s2']);
    expect(ids(filterSolves(solves, { ...DEFAULT_QUERY, text: '1:01' }, 2))).toEqual(['s5']);
    // The DNF's raw 8.00 is not shown, so it isn't found.
    expect(ids(filterSolves(solves, { ...DEFAULT_QUERY, text: '8' }, 2))).toEqual([]);
  });

  it('matches comments without case or accents', () => {
    expect(ids(filterSolves(solves, { ...DEFAULT_QUERY, text: 'cruz' }, 2))).toEqual(['s3']);
    expect(ids(filterSolves(solves, { ...DEFAULT_QUERY, text: 'páusa' }, 2))).toEqual(['s3']);
  });

  it('filters by penalty and comment', () => {
    expect(ids(filterSolves(solves, { ...DEFAULT_QUERY, filter: 'plus2' }, 2))).toEqual(['s2']);
    expect(ids(filterSolves(solves, { ...DEFAULT_QUERY, filter: 'dnf' }, 2))).toEqual(['s4']);
    expect(ids(filterSolves(solves, { ...DEFAULT_QUERY, filter: 'commented' }, 2))).toEqual([
      's5',
      's3',
    ]);
  });

  it('knows when sort or filter changed', () => {
    expect(isRefined(DEFAULT_QUERY)).toBe(false);
    expect(isRefined({ ...DEFAULT_QUERY, text: 'x' })).toBe(false);
    expect(isRefined({ ...DEFAULT_QUERY, sort: 'oldest' })).toBe(true);
  });
});
