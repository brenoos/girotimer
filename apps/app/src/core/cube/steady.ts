/**
 * A cube with a gyroscope says how it is held some eleven times a second, at
 * its own pace. Drawn as it comes, it would jump. This goes on between one
 * reading and the next: it supposes the cube keeps turning as it was, for a
 * while, and moves what is drawn towards there. Worklets.
 */
import { between, composed, normalized, undone, type Pose } from './pose';

export type Steady = {
  /** What is drawn. */
  shown: Pose;
  /** The last reading, and when it was heard. */
  heard: Pose;
  heardAt: number;
  /** How it was turning then: around x, y and z, in radians per millisecond. */
  speed: readonly [x: number, y: number, z: number];
};

/** Readings closer than this came together, late: their rhythm says nothing of the speed. */
const SHORTEST_GAP = 50;
/** After a silence as long as this, it isn't known how it is turning. */
const LONGEST_GAP = 400;
/** For how long it is supposed to keep turning, slower and slower. */
const COASTING_MS = 90;
/** Without news for this long, it goes back to the last reading, in about as long again. */
const SILENCE_MS = 300;
/** When there is certainly nothing left to move, after the last reading. */
export const STEADY_REST_MS = 2000;
/** What is drawn gets two thirds of the way there in this time. */
const CATCH_UP_MS = 50;
/** Nearer than this (radians) it is there. */
const THERE = 0.002;

/** `pose` as a turn around an axis: its three parts are the axis by the angle, the short way. */
export function rotationOf(pose: Pose): [x: number, y: number, z: number] {
  'worklet';
  const sign = pose[0] < 0 ? -1 : 1;
  const sine = Math.hypot(pose[1], pose[2], pose[3]);
  if (sine < 1e-9) return [0, 0, 0];
  const angle = 2 * Math.atan2(sine, Math.abs(pose[0]));
  const scale = (sign * angle) / sine;
  return [pose[1] * scale, pose[2] * scale, pose[3] * scale];
}

export function poseTurning(x: number, y: number, z: number): Pose {
  'worklet';
  const angle = Math.hypot(x, y, z);
  if (angle < 1e-9) return [1, 0, 0, 0];
  const scale = Math.sin(angle / 2) / angle;
  return [Math.cos(angle / 2), x * scale, y * scale, z * scale];
}

/** A reading came. */
export function steadyHeard(before: Steady | null, reading: Pose, at: number): Steady {
  'worklet';
  if (before === null) return { shown: reading, heard: reading, heardAt: at, speed: [0, 0, 0] };
  const gap = at - before.heardAt;
  const turn = rotationOf(composed(reading, undone(before.heard)));
  const share = gap > LONGEST_GAP ? 0 : 1 / Math.max(gap, SHORTEST_GAP);
  return {
    shown: before.shown,
    heard: reading,
    heardAt: at,
    speed: [turn[0] * share, turn[1] * share, turn[2] * share],
  };
}

/** A frame later: the same object when there is nothing left to move. */
export function steadyMoved(state: Steady, at: number, elapsed: number): Steady {
  'worklet';
  const since = Math.max(0, at - state.heardAt);
  const belief = since < SILENCE_MS ? 1 : Math.exp(1 - since / SILENCE_MS);
  const coasted = COASTING_MS * (1 - Math.exp(-since / COASTING_MS)) * belief;
  const [x, y, z] = state.speed;
  const target = normalized(
    composed(poseTurning(x * coasted, y * coasted, z * coasted), state.heard),
  );
  const [leftX, leftY, leftZ] = rotationOf(composed(target, undone(state.shown)));
  if (Math.hypot(leftX, leftY, leftZ) < THERE) return state;
  const shown = between(state.shown, target, 1 - Math.exp(-elapsed / CATCH_UP_MS));
  return { shown, heard: state.heard, heardAt: state.heardAt, speed: state.speed };
}
