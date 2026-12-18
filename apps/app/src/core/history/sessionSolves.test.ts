import { describe, expect, it } from 'vitest';

import { createSessionSolves, type ReadBack } from './sessionSolves';

type Solve = { id: string; sessionId: string; createdAt: number; timeMs: number };

const row = (rowId: number, id: string, createdAt: number, extra: Partial<Solve> = {}) =>
  ({
    rowId,
    solve: { id, sessionId: 'main', createdAt, timeMs: 10_000, ...extra },
  }) satisfies ReadBack<Solve>;

/** Three solves of "main", as a full read gives them. */
const start = () =>
  createSessionSolves('main', [row(1, 'a', 100), row(2, 'b', 200), row(4, 'c', 300)]);
const ids = (list: ReturnType<typeof start>) => list.solves().map((solve) => solve.id);

describe('createSessionSolves', () => {
  it('lists the solves read, in their order', () => {
    expect(ids(start())).toEqual(['a', 'b', 'c']);
  });

  it('adds a new solve at the end, keeping the others as they were', () => {
    const list = start();
    const before = list.solves();
    expect(list.apply([5], [row(5, 'd', 400)])).toBe(true);
    expect(ids(list)).toEqual(['a', 'b', 'c', 'd']);
    expect(list.solves()).not.toBe(before);
    expect(list.solves()[0]).toBe(before[0]);
    expect(before.map((solve) => solve.id)).toEqual(['a', 'b', 'c']);
  });

  it('leaves the list alone for a solve of another session', () => {
    const list = start();
    const before = list.solves();
    expect(list.apply([5], [row(5, 'x', 400, { sessionId: 'other' })])).toBe(false);
    expect(list.solves()).toBe(before);
  });

  it('leaves the list alone for a row it never had that is gone', () => {
    const list = start();
    expect(list.apply([9], [])).toBe(false);
  });

  it('takes a changed solve in its place', () => {
    const list = start();
    expect(list.apply([2], [row(2, 'b', 200, { timeMs: 12_000 })])).toBe(true);
    expect(ids(list)).toEqual(['a', 'b', 'c']);
    expect(list.solves()[1]!.timeMs).toBe(12_000);
  });

  it('drops a deleted solve', () => {
    const list = start();
    expect(list.apply([4], [])).toBe(true);
    expect(ids(list)).toEqual(['a', 'b']);
    // Gone for good: a later change to that row is someone else's.
    expect(list.apply([4], [])).toBe(false);
  });

  it('drops a solve moved to another session', () => {
    const list = start();
    expect(list.apply([1], [row(1, 'a', 100, { sessionId: 'other' })])).toBe(true);
    expect(ids(list)).toEqual(['b', 'c']);
  });

  it('places a solve moved in by its time', () => {
    const list = start();
    expect(list.apply([7], [row(7, 'm', 250)])).toBe(true);
    expect(ids(list)).toEqual(['a', 'b', 'm', 'c']);
    expect(list.apply([8], [row(8, 'first', 50)])).toBe(true);
    expect(ids(list)).toEqual(['first', 'a', 'b', 'm', 'c']);
  });

  it('orders solves made at the same moment by their rows, as the table does', () => {
    const list = createSessionSolves('main', [row(1, 'a', 100), row(3, 'c', 100)]);
    list.apply([2], [row(2, 'b', 100)]);
    expect(ids(list)).toEqual(['a', 'b', 'c']);
    list.apply([9, 8], [row(9, 'e', 100), row(8, 'd', 100)]);
    expect(ids(list)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('keeps one copy of a solve written again at another row', () => {
    const list = start();
    // INSERT OR REPLACE deletes the old row without saying so.
    expect(list.apply([6], [row(6, 'b', 200, { timeMs: 9_000 })])).toBe(true);
    expect(ids(list)).toEqual(['a', 'b', 'c']);
    expect(list.solves()[1]!.timeMs).toBe(9_000);
    // Its old row is no longer its own.
    expect(list.apply([2], [])).toBe(false);
    expect(list.apply([6], [])).toBe(true);
    expect(ids(list)).toEqual(['a', 'c']);
  });

  it('puts back a solve deleted and restored in the same batch', () => {
    const list = start();
    expect(list.apply([4, 5], [row(5, 'c', 300)])).toBe(true);
    expect(ids(list)).toEqual(['a', 'b', 'c']);
  });

  it('takes many changes at once', () => {
    const list = start();
    list.apply(
      [1, 2, 10, 11, 12],
      [
        row(12, 'z', 50),
        row(2, 'b', 200, { sessionId: 'other' }),
        row(10, 'y', 350),
        row(11, 'x', 150),
      ],
    );
    expect(ids(list)).toEqual(['z', 'x', 'c', 'y']);
  });

  it('starts empty', () => {
    const list = createSessionSolves<Solve>('main', []);
    expect(list.solves()).toEqual([]);
    expect(list.apply([1], [row(1, 'a', 100)])).toBe(true);
    expect(ids(list)).toEqual(['a']);
  });
});
