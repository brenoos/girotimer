import { describe, expect, it } from 'vitest';

import { formatAverage } from '../format/time';
import {
  bestAverage,
  currentAverage,
  DNF,
  trimCount,
  trimmedAverage,
  trimmedIndexes,
  type TimedSolve,
} from './averages';
import { computeSessionStats } from './session';

const ok = (timeMs: number): TimedSolve => ({ timeMs, penalty: 'none' });
const plus2 = (timeMs: number): TimedSolve => ({ timeMs, penalty: 'plus2' });
const dnf = (timeMs = 1000): TimedSolve => ({ timeMs, penalty: 'dnf' });

describe('trimCount', () => {
  it('drops 5% at each end, rounded up', () => {
    expect(trimCount(5)).toBe(1);
    expect(trimCount(12)).toBe(1);
    expect(trimCount(50)).toBe(3);
    expect(trimCount(100)).toBe(5);
    expect(trimCount(1000)).toBe(50);
  });
});

describe('trimmedAverage', () => {
  it('drops the best and worst of five', () => {
    expect(trimmedAverage([10, 12, 11, 15, 9])).toBe(11);
  });

  it('counts one DNF as the worst result', () => {
    expect(trimmedAverage([10, 12, 11, DNF, 9])).toBe(11);
  });

  it('is a DNF with more DNFs than can be trimmed', () => {
    expect(trimmedAverage([10, DNF, 11, DNF, 9])).toBe(DNF);
  });

  it('trims five at each end for ao100', () => {
    const values = Array.from({ length: 100 }, (_, index) => index + 1);
    // Keeps 6..95, whose mean is 50.5.
    expect(trimmedAverage(values)).toBe(50.5);
  });
});

describe('currentAverage', () => {
  it('uses the most recent solves and applies +2', () => {
    const solves = [ok(99_000), ok(10_000), ok(12_000), plus2(9_000), ok(15_000), ok(9_000)];
    // Last five: 10, 12, 11 (+2), 15, 9 → 11.
    expect(currentAverage(solves, 5)).toBe(11_000);
  });

  it('is null without enough solves', () => {
    expect(currentAverage([ok(1), ok(2)], 5)).toBeNull();
  });
});

describe('bestAverage', () => {
  it('matches a brute-force search over every window', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const solves: TimedSolve[] = Array.from({ length: 300 }, () => {
      const draw = random();
      if (draw < 0.05) return dnf();
      if (draw < 0.1) return plus2(8_000 + Math.floor(random() * 10_000));
      return ok(8_000 + Math.floor(random() * 10_000));
    });

    for (const size of [5, 12, 100]) {
      let brute = Number.POSITIVE_INFINITY;
      let bruteStart = -1;
      for (let start = 0; start + size <= solves.length; start++) {
        const value = currentAverage(solves.slice(start, start + size), size)!;
        if (value < brute) {
          brute = value;
          bruteStart = start;
        }
      }
      const best = bestAverage(solves, size)!;
      expect(best.value).toBeCloseTo(brute, 6);
      expect(best.start).toBe(bruteStart);
    }
  });

  it('reproduces the reference best ao5 from the app screenshot', () => {
    // 43.38, 1:13.94, 44.54, 47.57, 53.44 → (43.38) (1:13.94) → 48.52
    const best = bestAverage([ok(43_380), ok(73_940), ok(44_540), ok(47_570), ok(53_440)], 5)!;
    expect(formatAverage(best.value)).toBe('48.52');
  });
});

describe('trimmedIndexes', () => {
  it('marks the trimmed results', () => {
    expect([...trimmedIndexes([43_380, 73_940, 44_540, 47_570, 53_440])].sort()).toEqual([0, 1]);
  });

  it('marks exactly one per side on ties', () => {
    expect(trimmedIndexes([10, 10, 10, 10, 10]).size).toBe(2);
  });
});

describe('formatAverage', () => {
  it('rounds to the nearest hundredth (singles truncate)', () => {
    expect(formatAverage(11_004)).toBe('11.00');
    expect(formatAverage(11_005)).toBe('11.01');
    expect(formatAverage(59_996)).toBe('1:00.00');
  });

  it('shows DNF and placeholders', () => {
    expect(formatAverage(DNF)).toBe('DNF');
    expect(formatAverage(null)).toBe('–');
  });
});

describe('computeSessionStats', () => {
  it('summarizes a session', () => {
    const stats = computeSessionStats([ok(10_000), dnf(), plus2(8_000), ok(12_000), ok(9_000)]);
    expect(stats.count).toBe(5);
    expect(stats.validCount).toBe(4);
    expect(stats.best).toBe(9_000);
    expect(stats.bestIndex).toBe(4);
    expect(stats.worst).toBe(12_000);
    // Valid results: 10, 10 (8 +2), 12, 9.
    expect(stats.mean).toBe(10_250);
    expect(stats.standardDeviation).toBeCloseTo(Math.sqrt(1_187_500), 6);
    // 10, DNF, 10, 12, 9 → drop 9 and DNF → (10 + 10 + 12) / 3.
    expect(stats.current.ao5).toBeCloseTo(32_000 / 3, 6);
    expect(stats.current.ao12).toBeNull();
  });

  it('handles an empty session', () => {
    const stats = computeSessionStats([]);
    expect(stats.best).toBeNull();
    expect(stats.mean).toBeNull();
    expect(stats.bestAverages.ao5).toBeNull();
  });
});
