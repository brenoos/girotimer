import { useEffect, useRef } from 'react';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { composed, undone, type Pose } from '@/core/cube/pose';
import { SOLVED } from '@/core/cube/state';
import { STEADY_REST_MS, steadyHeard, steadyMoved, type Steady } from '@/core/cube/steady';
import type { Quaternion } from '@/core/smartCube/types';
import { subscribeToCube, useDevice } from '@/state/device';
import { usePreferences } from '@/state/preferences';

import { useCubeMotion, type CubeMotion } from './useCubeMotion';

/** The connected cube, turning on the screen as it does in the hand. */
export function useLiveCube(): CubeMotion {
  const motion = useCubeMotion(useDevice.getState().facelets ?? SOLVED);
  const { turn, show } = motion;
  useEffect(() => {
    const current = useDevice.getState().facelets;
    if (current) show(current);
    return subscribeToCube((signal) => {
      if (signal.kind === 'move') turn(signal.move);
      else if (signal.kind === 'jump') show(signal.facelets);
    });
  }, [turn, show]);
  return motion;
}

/** The cube's own axes are x to red, y to blue and z to white. */
const poseOf = ({ w, x, y, z }: Quaternion): Pose => [w, x, y, z];
/** On ours, y is white and z is green. */
const onOurAxes = ([w, x, y, z]: Pose): Pose => [w, x, z, -y];

/** How the cube was turned when it was said to be white up and green in front. */
let reference: Pose | null = null;
let latest: Pose | null = null;

/** Takes the cube as it is held now for white up and green in front. */
export function alignOrientation() {
  reference = latest;
}

/** The same clock the frames are told by. */
function now(): number {
  'worklet';
  return performance.now();
}

/**
 * How the connected cube is turned in the hand, since it was aligned (or
 * connected); null while it doesn't say, or with the gyroscope turned off. The
 * readings are far apart: between them it goes on as it was (`core/cube/steady`).
 * Not `watched`, it stays as it is.
 */
export function useCubeOrientation(watched = true): SharedValue<Pose | null> {
  const enabled = usePreferences((store) => store.cubeGyroscope);
  const orientation = useSharedValue<Pose | null>(null);
  const steady = useSharedValue<Steady | null>(null);

  const frame = useFrameCallback(({ timeSincePreviousFrame }) => {
    'worklet';
    const before = steady.get();
    if (before === null) return;
    const after = steadyMoved(before, now(), timeSincePreviousFrame ?? 0);
    if (after === before) return;
    steady.set(after);
    orientation.set(after.shown);
  }, false);

  const hear = (reading: Pose) => {
    'worklet';
    const before = steady.get();
    const after = steadyHeard(before, reading, now());
    steady.set(after);
    if (before === null) orientation.set(after.shown);
  };
  const forget = () => {
    'worklet';
    steady.set(null);
    orientation.set(null);
  };

  const isWatched = useRef(watched);
  useEffect(() => {
    isWatched.current = watched;
  }, [watched]);

  useEffect(() => {
    let resting: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeToCube((signal) => {
      if (signal.kind === 'disconnected') {
        reference = null;
        latest = null;
        scheduleOnUI(forget);
      } else if (signal.kind === 'orientation') {
        latest = poseOf(signal.quaternion);
        reference ??= latest;
        if (!enabled || !isWatched.current) return;
        scheduleOnUI(hear, onOurAxes(composed(undone(reference), latest)));
        frame.setActive(true);
        clearTimeout(resting);
        resting = setTimeout(() => frame.setActive(false), STEADY_REST_MS);
      }
    });
    return () => {
      unsubscribe();
      clearTimeout(resting);
      frame.setActive(false);
      scheduleOnUI(forget);
    };
    // hear and forget only touch shared values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, frame]);
  return orientation;
}
