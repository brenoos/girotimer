import { describe, expect, it } from 'vitest';

import { currentMean, bestMean, DNF, meanOf, type TimedSolve } from './averages';
import { bestOf, currentOf, measureName, measuresFor, mo } from './measures';
import { computeSessionStats } from './session';

const ok = (timeMs: number): TimedSolve => ({ timeMs, penalty: 'none' });
const dnf: TimedSolve = { timeMs: 1000, penalty: 'dnf' };

describe('means', () => {
  it('takes the plain mean, and any DNF makes it a DNF', () => {
    expect(meanOf([60, 62, 64])).toBe(62);
    expect(meanOf([60, DNF, 64])).toBe(DNF);
    expect(currentMean([ok(1), ok(60), ok(62), ok(64)], 3)).toBe(62);
    expect(currentMean([ok(1)], 3)).toBeNull();
  });

  it('finds the best mean of 3 like a brute-force search', () => {
    const solves = [ok(70), ok(60), dnf, ok(50), ok(52), ok(54), ok(40), dnf, ok(41)];
    let brute = { value: Number.POSITIVE_INFINITY, start: -1 };
    for (let start = 0; start + 3 <= solves.length; start++) {
      const value = currentMean(solves.slice(start, start + 3), 3)!;
      if (value < brute.value) brute = { value, start };
    }
    expect(bestMean(solves, 3)).toEqual(brute);
    expect(bestMean(solves, 3)).toEqual({ value: 146 / 3, start: 4 });
  });
});

describe('measures', () => {
  it('uses mo3 first for 6x6 and 7x7 only', () => {
    expect(measuresFor('333', false).map(measureName)).toEqual(['ao5', 'ao12', 'ao100']);
    expect(measuresFor('777', false).map(measureName)).toEqual(['mo3', 'ao5', 'ao12', 'ao100']);
    expect(measuresFor('222', true).map(measureName)).toEqual([
      'ao5',
      'ao12',
      'ao50',
      'ao100',
      'ao1000',
    ]);
  });

  it('computes each measure by kind', () => {
    const solves = [ok(10), ok(20), ok(30)];
    expect(currentOf(solves, mo(3))).toBe(20);
    expect(bestOf(solves, mo(3))).toEqual({ value: 20, start: 0 });
  });

  it('keys session stats by measure name', () => {
    const solves = Array.from({ length: 60 }, (_, index) => ok(10_000 + index));
    const stats = computeSessionStats(solves, measuresFor('666', true));
    expect(stats.current.mo3).toBe(10_058);
    expect(stats.current.ao50).not.toBeNull();
    expect(stats.current.ao100).toBeNull();
    expect(stats.bestAverages.mo3).toEqual({ value: 10_001, start: 0 });
  });
});
