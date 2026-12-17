import { useEffect, useState } from 'react';
import {
  cancelAnimation,
  Easing,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { FACES, faceOf, quartersOf, turned, type Facelets, type Move } from '@/core/cube/state';

/** What is drawn: the cube before the turn under way, and that turn. */
export type CubeScene = {
  facelets: Facelets;
  /** 0 to 5 as in `FACES`; −1 when nothing turns. */
  face: number;
  quarters: number;
  /** The turn is under way while `progress` goes from this to one more. */
  index: number;
};

export type CubeMotion = {
  scene: SharedValue<CubeScene>;
  /** Grows by one with each turn: see `CubeScene.index`. */
  progress: SharedValue<number>;
  /** Turns a layer, after the turns still waiting. */
  turn: (move: Move) => void;
  /** Shows another cube at once. */
  show: (facelets: Facelets) => void;
};

type Controller = Pick<CubeMotion, 'turn' | 'show'> & {
  configure: (options: { still: boolean; turnMs: number }) => void;
};

/** A quarter turn. Half turns take a little longer, and waiting turns hurry it. */
const TURN_MS = 110;
const HALF_TURN = 1.4;
const HURRY = 0.5;
const TURN_EASING = Easing.out(Easing.quad);
/** With more turns than this waiting, the drawing skips to where the cube is. */
const MAXIMUM_WAITING = 6;

function createController(
  initial: Facelets,
  scene: SharedValue<CubeScene>,
  progress: SharedValue<number>,
): Controller {
  let options = { still: false, turnMs: TURN_MS };
  let shown = initial;
  let waiting: Move[] = [];
  let turning = false;
  let count = 0;

  const show = (facelets: Facelets) => {
    waiting = [];
    turning = false;
    shown = facelets;
    count += 1;
    cancelAnimation(progress);
    progress.set(count);
    scene.set({ facelets, face: -1, quarters: 0, index: count });
  };

  const finish = (index: number) => {
    // Shown another cube meanwhile.
    if (count !== index + 1 || !turning) return;
    turning = false;
    advance();
  };

  const advance = () => {
    if (turning) return;
    const move = waiting.shift();
    if (move === undefined) return;
    const index = count;
    const before = shown;
    turning = true;
    shown = turned(before, move);
    count = index + 1;
    const face = FACES.indexOf(faceOf(move));
    const quarters = quartersOf(move);
    const duration =
      options.turnMs * (quarters === 2 ? HALF_TURN : 1) * (waiting.length > 0 ? HURRY : 1);
    scene.set({ facelets: before, face, quarters, index });
    progress.set(
      withTiming(index + 1, { duration, easing: TURN_EASING }, (complete) => {
        'worklet';
        if (complete) scheduleOnRN(finish, index);
      }),
    );
  };

  return {
    show,
    turn: (move) => {
      waiting.push(move);
      if (options.still || waiting.length > MAXIMUM_WAITING) show(waiting.reduce(turned, shown));
      else advance();
    },
    configure: (next) => {
      options = next;
    },
  };
}

/**
 * A cube that turns on the screen. Each turn is a scene of its own, and the
 * progress never goes back: a scene put on the screen late still shows its
 * turn complete, so nothing flickers between one turn and the next.
 */
export function useCubeMotion(initial: Facelets, turnMs = TURN_MS): CubeMotion {
  const still = useReducedMotion();
  const progress = useSharedValue(0);
  const scene = useSharedValue<CubeScene>({ facelets: initial, face: -1, quarters: 0, index: 0 });
  const [controller] = useState(() => createController(initial, scene, progress));
  useEffect(() => controller.configure({ still, turnMs }), [controller, still, turnMs]);
  return { scene, progress, turn: controller.turn, show: controller.show };
}
