import { describe, expect, it } from 'vitest';

import { solveTime, timesOf, type HeardMove } from './time';

let seed = 1;
function random(): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}

type Simulation = {
  count?: number;
  duration?: number;
  /** How many of its own milliseconds the cube counts for each true one. */
  skew?: number;
  /** The wait of a turn, between these. */
  delays?: readonly [number, number];
  /** How often, of 1, the connection stops for a moment and what was made arrives at once. */
  stalls?: number;
  /** How often, of 1, a turn comes without its time (never the first or the last). */
  lost?: number;
};

/** Turns made at random times, and how they arrive. */
function simulated({
  count = 60,
  duration = 12_000,
  skew = 1,
  delays = [0, 60],
  stalls = 0,
  lost = 0,
}: Simulation) {
  const pauses = Array.from({ length: count - 1 }, () => 0.1 + random() * 2);
  const whole = pauses.reduce((sum, pause) => sum + pause, 0);
  let made = 0;
  const truth = [0, ...pauses.map((pause) => (made += (pause * duration) / whole))];
  let arrived = 0;
  let stalledUntil = -1;
  const moves = truth.map((time, index): HeardMove => {
    if (time > stalledUntil && random() < stalls) stalledUntil = time + 60 + random() * 200;
    const arrival = time + delays[0] + random() * (delays[1] - delays[0]);
    arrived = Math.max(arrived, arrival, stalledUntil);
    const isLost = index > 0 && index < count - 1 && random() < lost;
    return {
      cubeMs: isLost ? null : Math.round(81_234 + time * skew),
      heardAt: Math.round(1_790_000_000_000 + arrived),
    };
  });
  return { truth, moves };
}

/** The errors of the whole time over many simulations, from the smallest. */
function errorsOf(simulation: Simulation, rounds = 100): number[] {
  seed = 5;
  const errors: number[] = [];
  for (let round = 0; round < rounds; round++) {
    const { truth, moves } = simulated(simulation);
    errors.push(Math.abs(solveTime(moves) - truth[truth.length - 1]!));
  }
  return errors.sort((first, second) => first - second);
}

const at = (errors: readonly number[], part: number) =>
  errors[Math.min(errors.length - 1, Math.floor(errors.length * part))]!;

const isWhole = (times: readonly number[]) =>
  times.every((time, index) => Number.isInteger(time) && time >= (times[index - 1] ?? 0));

describe('the time of a solve', () => {
  it('is within 10 ms of 12 s, with a clock 3% off and waits of up to 60 ms', () => {
    for (const skew of [0.97, 0.99, 1, 1.01, 1.03]) {
      const errors = errorsOf({ skew });
      expect(at(errors, 0.5), `${skew}`).toBeLessThanOrEqual(4);
      expect(at(errors, 0.95), `${skew}`).toBeLessThanOrEqual(10);
      // With waits all over those 60 ms, a few solves say too little.
      expect(at(errors, 1), `${skew}`).toBeLessThanOrEqual(20);
    }
  });

  it('is within 10 ms with the waits of a connection at 30 ms, and with a tail', () => {
    for (const skew of [0.97, 1, 1.03]) {
      expect(at(errorsOf({ skew, delays: [5, 35] }), 0.99)).toBeLessThanOrEqual(10);
      expect(at(errorsOf({ skew, delays: [5, 35], stalls: 0.07 }), 0.95)).toBeLessThanOrEqual(10);
    }
  });

  it('is not moved by bursts or lost times', () => {
    for (const skew of [0.97, 1.03]) {
      const errors = errorsOf({ skew, delays: [0, 30], stalls: 0.1, lost: 0.1 });
      expect(at(errors, 0.95)).toBeLessThanOrEqual(10);
    }
  });

  it('is exact with clocks that agree', () => {
    for (const skew of [0.97, 1, 1.03]) {
      const { moves, truth } = simulated({ skew, delays: [20, 20] });
      const times = timesOf(moves);
      times.forEach((time, index) => expect(Math.abs(time - truth[index]!)).toBeLessThanOrEqual(2));
    }
  });

  it('expects a clock that is nearly right when the solve is short', () => {
    const errors = errorsOf({ count: 10, duration: 2500, delays: [0, 100] });
    expect(at(errors, 0.9)).toBeLessThanOrEqual(38);
  });

  it('is not moved by a last turn that arrives late', () => {
    const { moves } = simulated({ skew: 1.02, delays: [0, 20] });
    const last = moves[moves.length - 1]!;
    moves[moves.length - 1] = { ...last, heardAt: last.heardAt + 2000 };
    expect(Math.abs(solveTime(moves) - 12_000)).toBeLessThanOrEqual(10);
  });

  it('takes two turns made in the same millisecond as such', () => {
    const { moves } = simulated({ delays: [20, 20] });
    const { cubeMs, heardAt } = moves[30]!;
    moves[30] = { cubeMs, heardAt: heardAt - 15 };
    moves[31] = { cubeMs, heardAt: heardAt + 40 };
    const times = timesOf(moves);
    expect(times[31]).toBe(times[30]);
  });

  it('stays right for long solves', () => {
    for (const skew of [0.97, 1.03]) {
      const errors = errorsOf({ skew, duration: 180_000, count: 250 }, 30);
      expect(at(errors, 0.9)).toBeLessThanOrEqual(10);
    }
  });

  it('is whole and never goes back, starting at 0', () => {
    seed = 9;
    for (let round = 0; round < 100; round++) {
      const { moves } = simulated({ count: 1 + Math.floor(random() * 80), lost: 0.3, stalls: 0.2 });
      const times = timesOf(moves);
      expect(times).toHaveLength(moves.length);
      expect(times[0]).toBe(0);
      expect(isWhole(times)).toBe(true);
      expect(solveTime(moves)).toBe(times[times.length - 1]);
    }
    expect(timesOf([])).toEqual([]);
    expect(solveTime([])).toBe(0);
    expect(timesOf([{ cubeMs: 5, heardAt: 9 }])).toEqual([0]);
    expect(timesOf([{ cubeMs: null, heardAt: 9 }])).toEqual([0]);
  });

  it('puts a turn without a time between its neighbours, where it was heard', () => {
    const moves = Array.from({ length: 20 }, (_, index): HeardMove => ({
      cubeMs: 1000 + index * 500,
      heardAt: 70_000 + index * 500,
    }));
    const without = (index: number, heardAt: number) =>
      moves.map((move, place) => (place === index ? { cubeMs: null, heardAt } : move));
    expect(timesOf(without(8, 70_000 + 4100))[8]).toBe(4100);
    // Heard with the turn after it, or after that.
    expect(timesOf(without(8, 70_000 + 4500))[8]).toBe(4500);
    expect(timesOf(without(8, 70_000 + 4900))[8]).toBe(4500);
    expect(timesOf(without(8, 70_000 + 3000))[8]).toBe(3500);
    // The last turn, with nothing after it.
    expect(timesOf(without(19, 70_000 + 9620))[19]).toBe(9620);
    // The first: the others are counted from it.
    expect(timesOf(without(0, 70_000 + 100)).slice(0, 3)).toEqual([0, 400, 900]);
  });

  it('takes the usual wait off a turn without a time', () => {
    const moves = Array.from({ length: 20 }, (_, index): HeardMove => ({
      cubeMs: index === 10 ? null : 1000 + index * 500,
      heardAt: 70_000 + index * 500 + (index > 1 && index < 18 ? 40 : 0),
    }));
    expect(Math.abs(timesOf(moves)[10]! - 5000)).toBeLessThanOrEqual(5);
  });

  it('leaves out a time that goes back, or jumps ahead of those after it', () => {
    const moves = Array.from({ length: 30 }, (_, index): HeardMove => ({
      cubeMs: 1000 + index * 400,
      heardAt: 70_000 + index * 400,
    }));
    for (const wrong of [0, 900_000]) {
      const times = timesOf(
        moves.map((move, index) => (index === 12 ? { ...move, cubeMs: wrong } : move)),
      );
      times.forEach((time, index) => expect(Math.abs(time - index * 400)).toBeLessThanOrEqual(5));
    }
    const broken = moves.map((move, index) => (index === 12 ? { ...move, cubeMs: NaN } : move));
    expect(timesOf(broken)[12]).toBe(4800);
    const endless = moves.map(({ cubeMs, heardAt }, index): HeardMove => ({
      cubeMs: index === 29 ? Infinity : cubeMs,
      heardAt: heardAt + (index % 3) * 10,
    }));
    timesOf(endless).forEach((time, index) => {
      expect(Math.abs(time - index * 400)).toBeLessThanOrEqual(index === 29 ? 15 : 5);
    });
  });

  it('takes the cube at its word when there is too little to compare', () => {
    const few: HeardMove[] = [0, 180, 420, 700].map((time, index) => ({
      cubeMs: 1000 + time,
      heardAt: 70_000 + time + (index % 2) * 50,
    }));
    expect(timesOf(few)).toEqual([0, 180, 420, 700]);
    // Many turns in little time: 60 ms of wait would be 4% of it.
    const quick = Array.from({ length: 12 }, (_, index): HeardMove => ({
      cubeMs: 1000 + index * 120,
      heardAt: 70_000 + index * 120 + (index > 6 ? 55 : 0),
    }));
    expect(solveTime(quick)).toBe(1320);
    // Few turns, with long pauses.
    const slow = [0, 900, 2100, 2900, 4000].map((time, index): HeardMove => ({
      cubeMs: 1000 + time,
      heardAt: 70_000 + time + (index % 2) * 50 + index * 10,
    }));
    expect(timesOf(slow)).toEqual([0, 900, 2100, 2900, 4000]);
    // But not when the two have nothing to do with each other.
    const nonsense = few.map((move, index) => ({ ...move, cubeMs: index * 10_000 }));
    expect(timesOf(nonsense)).toEqual([0, 230, 420, 750]);
  });

  it('goes by when turns were heard if the cube has no clock to speak of', () => {
    const make = (cubeMsOf: (index: number) => number | null) =>
      Array.from({ length: 40 }, (_, index): HeardMove => ({
        cubeMs: cubeMsOf(index),
        heardAt: 70_000 + index * 300 + (index % 3) * 10,
      }));
    const heard = Array.from({ length: 40 }, (_, index) => index * 300 + (index % 3) * 10);
    // In tenths, stopped, missing, twice as fast, 6% off either way.
    for (const cubeMsOf of [
      (index: number) => index * 3,
      () => 1000,
      () => null,
      (index: number) => index * 600,
      (index: number) => Math.round(index * 300 * 1.06),
      (index: number) => Math.round(index * 300 * 0.94),
    ]) {
      expect(timesOf(make(cubeMsOf))).toEqual(heard);
    }
    // 4.5% off is still a clock, and it says more than when turns were heard.
    for (const skew of [0.957, 1.045]) {
      const times = timesOf(make((index) => Math.round(index * 300 * skew)));
      times.forEach((time, index) => expect(Math.abs(time - index * 300)).toBeLessThanOrEqual(6));
    }
  });

  it('is not thrown off by turns heard out of order', () => {
    const moves = Array.from({ length: 30 }, (_, index): HeardMove => ({
      cubeMs: null,
      heardAt: 70_000 + index * 400 - (index === 12 ? 1000 : 0),
    }));
    expect(isWhole(timesOf(moves))).toBe(true);
    expect(timesOf(moves)[12]).toBe(4400);
  });
});

describe('a pause the cube could not count', () => {
  /** Turns 400 ms apart, with a pause that comes without its time and isn't in the clock. */
  const withPause = (count: number, after: number, pause: number) => {
    let cube = 5_000;
    let at = 1_000_000;
    return Array.from({ length: count }, (_, index): HeardMove => {
      const isPause = index === count - after;
      if (index > 0) at += isPause ? pause : 400;
      if (index > 0 && !isPause) cube += 400;
      return { cubeMs: isPause ? null : cube, heardAt: at + (index % 3) * 15 };
    });
  };

  it('is in the time, wherever it comes', () => {
    for (const count of [20, 60, 160]) {
      for (const after of [2, 3, 8, 12, 19]) {
        for (const pause of [66_000, 70_000, 600_000]) {
          const truth = (count - 2) * 400 + pause;
          const error = Math.abs(solveTime(withPause(count, after, pause)) - truth);
          expect(error, `${count} turns, ${after} after ${pause} ms`).toBeLessThan(60);
        }
      }
    }
  });

  it('can come more than once', () => {
    const first = withPause(40, 20, 70_000);
    const last = first[first.length - 1]!;
    const second = withPause(30, 10, 90_000).map(({ cubeMs, heardAt }) => ({
      cubeMs: cubeMs === null ? null : cubeMs + last.cubeMs!,
      heardAt: heardAt - 1_000_000 + last.heardAt + 5_000,
    }));
    const truth = 38 * 400 + 70_000 + 28 * 400 + 90_000 + 5_000;
    expect(Math.abs(solveTime([...first, ...second]) - truth)).toBeLessThan(120);
  });

  it('is not one when a turn only came late', () => {
    const { truth, moves } = simulated({ count: 60, duration: 12_000, lost: 0.3, stalls: 0.1 });
    const late = moves.map((move, index) =>
      index > 40 && index < 46 ? { ...move, heardAt: move.heardAt + 900 } : move,
    );
    expect(Math.abs(solveTime(late) - truth[truth.length - 1]!)).toBeLessThan(150);
  });
});
