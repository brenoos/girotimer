import { describe, expect, it } from 'vitest';

import { seeded } from '../cube/solver/testing';
import {
  addResult,
  beginRun,
  caseAt,
  figuresOf,
  placeAfter,
  progressOf,
  removeResult,
  repeatLast,
  restoreResult,
  shuffled,
  summaryOf,
  type Plan,
  type Run,
} from './plan';

const PLAN: Plan = { cases: ['PLL T', 'PLL Y', 'PLL F'], endless: false };
const ENDLESS: Plan = { cases: ['PLL T'], endless: true };
const made = (run: Run, ...times: number[]) =>
  times.reduce((state, timeMs) => addResult(state, { timeMs, best: false }), run);

describe('a plan', () => {
  it('goes through its cases once, in order', () => {
    const run = made(beginRun(PLAN), 1000, 2000, 3000);
    expect(run.results.map((result) => result.case)).toEqual(PLAN.cases);
    expect(run.place).toBeNull();
    expect(placeAfter(PLAN, 1)).toBe(2);
    expect(placeAfter(PLAN, 2)).toBeNull();
    expect(addResult(run, { timeMs: 1, best: false })).toBe(run);
  });

  it('without an end is the same one again and again', () => {
    const run = made(beginRun(ENDLESS), 1, 2, 3, 4);
    expect(run.results.every((result) => result.case === 'PLL T')).toBe(true);
    expect(run.place).toBe(4);
    expect(caseAt(ENDLESS, 9)).toBe('PLL T');
    expect(placeAfter(ENDLESS, 0)).toBe(1);
    expect(progressOf(run)).toBeNull();
  });

  it('without cases has nothing to do', () => {
    expect(beginRun({ cases: [], endless: false }).place).toBeNull();
  });

  it('is in any order, all equally likely', () => {
    const counts = new Map<string, number>();
    const random = seeded(3);
    for (let time = 0; time < 6000; time++) {
      const key = shuffled(['a', 'b', 'c'], random).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    for (const count of counts.values()) expect(Math.abs(count - 1000)).toBeLessThan(130);
  });
});

describe('repeating', () => {
  it('does the last one again, and then goes on', () => {
    const again = repeatLast(made(beginRun(PLAN), 1000, 2000));
    expect(again.place).toBe(1);
    const after = made(again, 1500);
    expect(after.results.map((result) => result.case)).toEqual(['PLL T', 'PLL Y', 'PLL Y']);
    expect(after.place).toBe(2);
  });

  it('the very last one brings the plan back', () => {
    const run = made(beginRun(PLAN), 1, 2, 3);
    expect(repeatLast(run).place).toBe(2);
  });

  it('is nothing before there is one', () => {
    const run = beginRun(PLAN);
    expect(repeatLast(run)).toBe(run);
  });

  it('counts as another try, so it gets another scramble', () => {
    const run = made(beginRun(PLAN), 1000);
    expect(repeatLast(run).tries).toBe(run.tries + 1);
  });
});

describe('deleting', () => {
  it('takes a result out, and puts it back where it was', () => {
    const run = made(beginRun(PLAN), 1000, 2000, 3000);
    const [first] = run.results;
    const without = removeResult(run, first!.key);
    expect(without.results.map(({ timeMs }) => timeMs)).toEqual([2000, 3000]);
    expect(without.place).toBe(run.place);
    expect(restoreResult(without, first!)).toEqual(run);
    expect(restoreResult(run, first!)).toEqual(run);
  });

  it('never makes two results alike', () => {
    const run = made(beginRun(ENDLESS), 1, 2);
    const after = made(removeResult(run, run.results[1]!.key), 3);
    expect(new Set(after.results.map(({ key }) => key)).size).toBe(2);
    expect(after.results[1]!.key).not.toBe(run.results[1]!.key);
  });
});

describe('progress', () => {
  it('is of the one to come, whose scramble is on the screen', () => {
    const run = beginRun(PLAN);
    expect(progressOf(run)).toEqual({ number: 1, count: 3 });
    const one = made(run, 1000);
    expect(progressOf(one)).toEqual({ number: 2, count: 3 });
    expect(progressOf(repeatLast(one))).toEqual({ number: 1, count: 3 });
  });

  it('stays at the last one at the end', () => {
    expect(progressOf(made(beginRun(PLAN), 1, 2, 3))).toEqual({ number: 3, count: 3 });
  });
});

describe('what it says', () => {
  it('has the mean and the best until now', () => {
    expect(figuresOf(beginRun(PLAN))).toBeNull();
    expect(figuresOf(made(beginRun(PLAN), 1000, 2000))).toEqual({ mean: 1500, best: 1000 });
  });

  it('compares each case with before, the slowest before first', () => {
    const before: Record<string, number> = { 'PLL T': 2500, 'PLL Y': 3000 };
    const run = made(repeatLast(made(beginRun(PLAN), 2600)), 2000, 3100, 4000);
    const summary = summaryOf(run, (name) => before[name] ?? null)!;
    expect(summary.rows).toEqual([
      { case: 'PLL Y', before: 3000, now: 3100, count: 1, better: false },
      { case: 'PLL T', before: 2500, now: 2300, count: 2, better: true },
      { case: 'PLL F', before: null, now: 4000, count: 1, better: false },
    ]);
    // Each case once, however many times it was made.
    expect(summary.mean).toBeCloseTo((3100 + 2300 + 4000) / 3);
  });

  it('is not better when it is the same', () => {
    expect(summaryOf(made(beginRun(PLAN), 2000), () => 2000)!.rows[0]!.better).toBe(false);
  });

  it('is nothing without cases', () => {
    expect(summaryOf(beginRun(PLAN), () => null)).toBeNull();
    const cross = made(beginRun({ cases: [null], endless: true }), 1000);
    expect(summaryOf(cross, () => null)).toBeNull();
  });
});
