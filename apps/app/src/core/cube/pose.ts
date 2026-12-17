/**
 * How the cube is turned, as a quaternion [w, x, y, z], on the axes of
 * `state.ts` (x to red, y to white, z to green). Worklets, so dragging and a
 * gyroscope turn the drawing on the UI thread.
 */
export type Pose = readonly [w: number, x: number, y: number, z: number];

export const IDENTITY: Pose = [1, 0, 0, 0];

/** First `first`, then `second` (both about fixed axes): second · first. */
export function composed(second: Pose, first: Pose): Pose {
  'worklet';
  const [w, x, y, z] = second;
  const [otherW, otherX, otherY, otherZ] = first;
  return [
    w * otherW - x * otherX - y * otherY - z * otherZ,
    w * otherX + x * otherW + y * otherZ - z * otherY,
    w * otherY - x * otherZ + y * otherW + z * otherX,
    w * otherZ + x * otherY - y * otherX + z * otherW,
  ];
}

/** The turn that takes back `pose`. */
export function undone(pose: Pose): Pose {
  'worklet';
  return [pose[0], -pose[1], -pose[2], -pose[3]];
}

/** Length 1 again, after many small turns; the identity when there is nothing left of it. */
export function normalized(pose: Pose): Pose {
  'worklet';
  const length = Math.hypot(pose[0], pose[1], pose[2], pose[3]);
  if (!(length > 0)) return [1, 0, 0, 0];
  return [pose[0] / length, pose[1] / length, pose[2] / length, pose[3] / length];
}

/** The cube turned `yaw` around the vertical axis, then tipped `pitch` towards the eye (radians). */
export function tilted(yaw: number, pitch: number): Pose {
  'worklet';
  const turn: Pose = [Math.cos(yaw / 2), 0, Math.sin(yaw / 2), 0];
  const tip: Pose = [Math.cos(pitch / 2), Math.sin(pitch / 2), 0, 0];
  return composed(tip, turn);
}

/** Part of the way from one pose to another, the short way round. */
export function between(from: Pose, to: Pose, share: number): Pose {
  'worklet';
  const dot = from[0] * to[0] + from[1] * to[1] + from[2] * to[2] + from[3] * to[3];
  const sign = dot < 0 ? -1 : 1;
  const near = Math.abs(dot) > 0.9995;
  const angle = near ? 0 : Math.acos(Math.min(1, Math.abs(dot)));
  const before = near ? 1 - share : Math.sin((1 - share) * angle) / Math.sin(angle);
  const after = sign * (near ? share : Math.sin(share * angle) / Math.sin(angle));
  return normalized([
    from[0] * before + to[0] * after,
    from[1] * before + to[1] * after,
    from[2] * before + to[2] * after,
    from[3] * before + to[3] * after,
  ]);
}

/** Where the cube's x, y and z point on the screen: nine numbers, axis by axis. */
export function axesOf(pose: Pose): number[] {
  'worklet';
  const [w, x, y, z] = pose;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y + w * z),
    2 * (x * z - w * y),
    2 * (x * y - w * z),
    1 - 2 * (x * x + z * z),
    2 * (y * z + w * x),
    2 * (x * z + w * y),
    2 * (y * z - w * x),
    1 - 2 * (x * x + y * y),
  ];
}

/** Held with three faces in sight, as it rests on the screen. */
export const RESTING_YAW = -0.62;
export const RESTING_PITCH = 0.5;
