import { describe, expect, it } from 'vitest';

import { composed, undone, type Pose } from './pose';
import { poseTurning, rotationOf, steadyHeard, steadyMoved, type Steady } from './steady';

const FRAME = 1000 / 60;
const distance = (first: Pose, second: Pose) =>
  Math.hypot(...rotationOf(composed(first, undone(second))));

/** Turns around y at `speed` radians a ms, read every `gap` ms and drawn each frame. */
function follow(speed: number, gap: number, until: number, stopAt = Infinity) {
  const truth = (at: number) => poseTurning(0, speed * Math.min(at, stopAt), 0);
  let state: Steady | null = null;
  let next = 0;
  const steps: number[] = [];
  const errors: number[] = [];
  let previous: Pose | null = null;
  for (let at = 0; at < until; at += FRAME) {
    while (next <= at) {
      state = steadyHeard(state, truth(next), next);
      next += gap;
    }
    state = steadyMoved(state!, at, FRAME);
    if (previous) steps.push(distance(state.shown, previous));
    errors.push(distance(state.shown, truth(at)));
    previous = state.shown;
  }
  return { state: state!, steps, errors, truth };
}

describe('rotations', () => {
  it('go there and back, the short way', () => {
    for (const turn of [
      [0.3, -0.2, 0.7],
      [0, 0, 0],
      [3, 0, 0],
      [0.001, 0, 0],
    ] as const) {
      const pose = poseTurning(turn[0], turn[1], turn[2]);
      rotationOf(pose).forEach((part, index) => expect(part).toBeCloseTo(turn[index]!, 9));
      // The same turn, written the other way.
      const other: Pose = [-pose[0], -pose[1], -pose[2], -pose[3]];
      rotationOf(other).forEach((part, index) => expect(part).toBeCloseTo(turn[index]!, 9));
    }
  });
});

describe('a cube that turns steadily', () => {
  // A quarter turn in 400 ms, read every 90 ms.
  const { steps, errors } = follow(Math.PI / 2 / 400, 90, 3000);

  it('moves every frame, by about the same', () => {
    const settled = steps.slice(30);
    const usual = ((Math.PI / 2) * FRAME) / 400;
    expect(Math.min(...settled)).toBeGreaterThan(usual * 0.6);
    expect(Math.max(...settled)).toBeLessThan(usual * 1.4);
  });

  it('is not far behind', () => {
    expect(Math.max(...errors.slice(30))).toBeLessThan(0.32);
  });
});

describe('a cube that stops', () => {
  const { state, truth, errors } = follow(0.004, 90, 2500, 1000);

  it('ends exactly where it is, and then nothing moves', () => {
    expect(distance(state.shown, truth(2500))).toBeLessThan(0.003);
    expect(steadyMoved(state, 4000, FRAME)).toBe(state);
  });

  it('goes a little past it at most', () => {
    expect(Math.max(...errors.slice(60))).toBeLessThan(0.4);
  });
});

describe('readings', () => {
  const still: Pose = [1, 0, 0, 0];
  const turned = poseTurning(0.5, 0, 0);

  it('show at once the first time', () => {
    expect(steadyHeard(null, turned, 5)).toEqual({
      shown: turned,
      heard: turned,
      heardAt: 5,
      speed: [0, 0, 0],
    });
  });

  it('do not move what is drawn by themselves', () => {
    const state = steadyHeard(steadyHeard(null, still, 0), turned, 90);
    expect(state.shown).toBe(still);
    expect(state.speed[0]).toBeCloseTo(0.5 / 90, 9);
  });

  it('that come together are not a great speed', () => {
    const state = steadyHeard(steadyHeard(null, still, 0), turned, 1);
    expect(state.speed[0]).toBeCloseTo(0.5 / 50, 9);
  });

  it('after a silence are no speed', () => {
    expect(steadyHeard(steadyHeard(null, still, 0), turned, 401).speed).toEqual([0, 0, 0]);
  });

  it('are never left behind: without any more, it arrives', () => {
    let state = steadyHeard(steadyHeard(null, still, 0), turned, 90);
    for (let at = 90; at < 3000; at += FRAME) state = steadyMoved(state, at, FRAME);
    expect(distance(state.shown, turned)).toBeLessThan(0.005);
  });

  it('that say nothing new leave it as it is', () => {
    const state = steadyHeard(steadyHeard(null, still, 0), still, 90);
    expect(steadyMoved(state, 100, FRAME)).toBe(state);
  });

  it('are gone past while the cube turns', () => {
    let state = steadyHeard(steadyHeard(null, still, 0), turned, 90);
    let furthest = 0;
    for (let at = 90; at < 300; at += FRAME) {
      state = steadyMoved(state, at, FRAME);
      furthest = Math.max(furthest, rotationOf(state.shown)[0]);
    }
    expect(furthest).toBeGreaterThan(0.7);
    expect(furthest).toBeLessThan(1);
  });
});
