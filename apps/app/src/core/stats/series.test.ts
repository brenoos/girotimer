import { describe, expect, it } from 'vitest';

import { DNF, type TimedSolve } from './averages';
import { histogram, median, quantile, rollingAverages } from './series';

const ok = (timeMs: number): TimedSolve => ({ timeMs, penalty: 'none' });

describe('rollingAverages', () => {
  it('is null until n solves, then the average ending at each solve', () => {
    const series = rollingAverages([ok(10), ok(12), ok(11), ok(15), ok(9), ok(30)], 5);
    expect(series.slice(0, 4)).toEqual([null, null, null, null]);
    expect(series[4]).toBe(11); // 10 12 11 15 9 → drop 9, 15
    expect(series[5]).toBe(38 / 3); // 12 11 15 9 30 → drop 9, 30
  });

  it('marks DNF averages as Infinity', () => {
    const dnf: TimedSolve = { timeMs: 1, penalty: 'dnf' };
    expect(rollingAverages([ok(1), dnf, dnf, ok(2), ok(3)], 5)[4]).toBe(DNF);
  });
});

describe('median and quantile', () => {
  it('handles odd and even lengths', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it('uses the nearest rank', () => {
    const values = Array.from({ length: 100 }, (_, index) => index + 1);
    expect(quantile(values, 0.95)).toBe(95);
    expect(quantile(values, 1)).toBe(100);
  });
});

describe('histogram', () => {
  it('counts values into equal bins', () => {
    const bins = histogram([0, 1, 2, 3, 4, 5, 6, 7, 8, 10], 5);
    expect(bins.map((bin) => bin.count)).toEqual([2, 2, 2, 2, 2]);
    expect(bins[0]).toEqual({ from: 0, to: 2, count: 2 });
  });

  it('ignores DNFs and folds slow outliers into the last bin', () => {
    const values = [...Array.from({ length: 30 }, (_, index) => 10 + index), 500, DNF];
    const bins = histogram(values, 4);
    expect(bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(31);
    expect(bins[bins.length - 1]!.to).toBeLessThan(500);
  });

  it('returns one bin when every time is equal, none when empty', () => {
    expect(histogram([5, 5, 5], 4)).toEqual([{ from: 5, to: 5, count: 3 }]);
    expect(histogram([DNF], 4)).toEqual([]);
  });
});

describe('a history of 130 thousand solves (csTimer)', () => {
  const count = 130_000;
  const solves = Array.from({ length: count }, (_, index) => ok(8_000 + ((index * 7_919) % 9_000)));
  const values = solves.map((solve) => solve.timeMs);

  it('draws the histogram', () => {
    const bins = histogram([...values, DNF], 30);
    expect(bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(count);
    expect(bins[0]!.from).toBe(8_000);
  });

  it('draws the trend and the median', () => {
    expect(rollingAverages(solves, 5)).toHaveLength(count);
    expect(median(values)).toBe(12_500);
  });
});
