import { describe, expect, it } from 'vitest';

import { axisLabel, axisOf, placeSpreads, runsOf } from './stagesChart';

let seed = 5;
function random(limit: number): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return Math.floor((seed / 4294967296) * limit);
}

describe('axisOf', () => {
  it('has round marks around the values', () => {
    expect(axisOf([4_580, 5_860], [5_100, null])).toEqual({
      bottom: 4_500,
      top: 6_000,
      gap: 500,
      marks: [4_500, 5_000, 5_500, 6_000],
    });
  });

  it('has room when every value is the same, and when there are none', () => {
    expect(axisOf([1_200, 1_200])).toMatchObject({ bottom: 1_200, top: 1_300 });
    expect(axisOf([null], [])).toMatchObject({ bottom: 0, top: 100, marks: [0, 100] });
  });

  it('holds any values with a few marks, from hundredths to hours', () => {
    for (let round = 0; round < 5_000; round++) {
      const size = 10 ** (1 + random(6));
      const values = Array.from({ length: 1 + random(8) }, () => random(size * 9));
      const { bottom, top, gap, marks } = axisOf(values);
      expect(bottom).toBeLessThanOrEqual(Math.min(...values));
      expect(top).toBeGreaterThanOrEqual(Math.max(...values));
      expect(top).toBeGreaterThan(bottom);
      expect(marks[0]).toBe(bottom);
      expect(marks[marks.length - 1]).toBe(top);
      expect(marks.length).toBeGreaterThanOrEqual(2);
      expect(marks.length).toBeLessThanOrEqual(6);
      expect(marks.every((mark) => mark % gap === 0)).toBe(true);
    }
  });
});

describe('axisLabel', () => {
  it('has the decimals the marks need', () => {
    expect(axisLabel(5_500, 500)).toBe('5.5');
    expect(axisLabel(5_000, 500)).toBe('5.0');
    expect(axisLabel(5_000, 1_000)).toBe('5');
    expect(axisLabel(5_250, 250)).toBe('5.25');
  });

  it('has minutes', () => {
    expect(axisLabel(60_000, 10_000)).toBe('1:00');
    expect(axisLabel(59_500, 500)).toBe('59.5');
    expect(axisLabel(65_500, 500)).toBe('1:05.5');
    expect(axisLabel(65_250, 250)).toBe('1:05.25');
    expect(axisLabel(754_000, 1_000)).toBe('12:34');
  });

  it('never gives two marks of an axis the same label', () => {
    for (let round = 0; round < 2_000; round++) {
      const size = 10 ** (1 + random(6));
      const { gap, marks } = axisOf([random(size * 9), random(size * 9)]);
      expect(new Set(marks.map((mark) => axisLabel(mark, gap))).size).toBe(marks.length);
    }
  });
});

describe('runsOf', () => {
  it('keeps every point when they fit, in runs split by the missing ones', () => {
    expect(runsOf([1, 2, null, 4, null, null, 7, 8], 100)).toEqual([
      [
        { index: 0, value: 1 },
        { index: 1, value: 2 },
      ],
      [{ index: 3, value: 4 }],
      [
        { index: 6, value: 7 },
        { index: 7, value: 8 },
      ],
    ]);
    expect(runsOf([null, null], 10)).toEqual([]);
    expect(runsOf([], 10)).toEqual([]);
  });

  it('keeps the least and the greatest of each column when they do not', () => {
    for (let round = 0; round < 200; round++) {
      const columns = 1 + random(300);
      const values = Array.from({ length: columns * 2 + 1 + random(4_000) }, () =>
        random(9) === 0 ? null : random(5_000),
      );
      const runs = runsOf(values, columns);
      const made = values.filter((value) => value !== null);
      if (made.length === 0) continue;
      expect(runs).toHaveLength(1);
      const points = runs[0]!;
      expect(points.length).toBeLessThanOrEqual(columns * 2 + 2);
      const size = values.length / columns;
      const kept = new Map<number, number[]>();
      const real = new Map<number, number[]>();
      const put = (into: Map<number, number[]>, index: number, value: number) => {
        const column = Math.floor(index / size);
        into.set(column, [...(into.get(column) ?? []), value]);
      };
      points.forEach(({ index, value }, place) => {
        expect(values[index]).toBe(value);
        if (place > 0) expect(index).toBeGreaterThan(points[place - 1]!.index);
        put(kept, index, value);
      });
      values.forEach((value, index) => value !== null && put(real, index, value));
      expect(kept.size).toBe(real.size);
      for (const [column, all] of real) {
        expect(Math.min(...kept.get(column)!)).toBe(Math.min(...all));
        expect(Math.max(...kept.get(column)!)).toBe(Math.max(...all));
      }
    }
  });
});

describe('placeSpreads', () => {
  const spread = (low: number, lower: number, median: number, upper: number, high: number) => ({
    low,
    lower,
    median,
    upper,
    high,
  });

  it('places each against its own median, on one scale', () => {
    const [cross, layers] = placeSpreads([
      spread(500, 750, 1_000, 1_250, 2_000),
      spread(4_000, 4_500, 5_000, 5_500, 6_000),
    ]);
    // The widest is the cross's slowest: twice its median, so it reaches the edge.
    expect(cross).toEqual({ low: 0.25, lower: 0.375, upper: 0.625, high: 1 });
    expect(layers!.low).toBeCloseTo(0.4, 10);
    expect(layers!.lower).toBeCloseTo(0.45, 10);
    expect(layers!.upper).toBeCloseTo(0.55, 10);
    expect(layers!.high).toBeCloseTo(0.6, 10);
  });

  it('reaches the other edge when it strays more under the median', () => {
    const [only] = placeSpreads([spread(100, 900, 1_000, 1_100, 1_200)]);
    expect(only!.low).toBeCloseTo(0, 10);
    expect(only!.high).toBeCloseTo(0.5 + 0.2 / 0.9 / 2, 10);
  });

  it('is all in the middle without any spread, and nothing for a stage without one', () => {
    const middle = { low: 0.5, lower: 0.5, upper: 0.5, high: 0.5 };
    expect(placeSpreads([spread(7, 7, 7, 7, 7), null])).toEqual([middle, null]);
    // A median of 0 has nothing to be compared with, and leaves the others as they are.
    const [none, other] = placeSpreads([spread(0, 0, 0, 0, 900), spread(1, 1, 2, 3, 4)]);
    expect(none).toEqual(middle);
    expect(other).toMatchObject({ low: 0.25, high: 1 });
  });
});
