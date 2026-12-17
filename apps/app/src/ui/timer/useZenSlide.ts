import { useEffect, useRef } from 'react';
import {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { fading } from '../fade';
import { motion } from '../tokens';

const IN_MS = 420;
const OUT_MS = 380;
/** Going in, the icons beside it start to leave first, so it doesn't cross them. */
const IN_AFTER_MS = 80;
/** Coming back, they wait until it's almost out of their place. */
const ICONS_AFTER_MS = 240;
const EASING = Easing.bezier(0.4, 0, 0.1, 1);

/**
 * On a phone the zen button sits before the header's other icons, and takes
 * the corner, `distance` to the right, once they leave. It slides there and
 * back; with reduced motion it fades out of one place and into the other. At
 * rest it isn't moved at all: laid out in the corner and drawn elsewhere, it
 * took the touches of the button it was over.
 */
export function useZenSlide(zen: boolean, distance: number) {
  const reduceMotion = useReducedMotion();
  /** 0 = beside the icons, 1 = in the corner. */
  const slide = useSharedValue(zen ? 1 : 0);
  const button = useSharedValue(1);
  const icons = useSharedValue(zen ? 0 : 1);
  const settled = useRef(zen);

  useEffect(() => {
    if (settled.current === zen) return;
    settled.current = zen;
    const quick = { duration: motion.quick, ...fading };
    if (reduceMotion) {
      button.set(withSequence(fading.reduceMotion, withTiming(0, quick), withTiming(1, quick)));
      slide.set(
        withDelay(motion.quick, withTiming(zen ? 1 : 0, { duration: 0 }), fading.reduceMotion),
      );
    } else {
      slide.set(
        zen
          ? withDelay(IN_AFTER_MS, withTiming(1, { duration: IN_MS, easing: EASING }))
          : withTiming(0, { duration: OUT_MS, easing: EASING }),
      );
    }
    icons.set(
      zen
        ? withTiming(0, quick)
        : withDelay(
            reduceMotion ? motion.quick : ICONS_AFTER_MS,
            withTiming(1, quick),
            fading.reduceMotion,
          ),
    );
  }, [zen, reduceMotion, slide, button, icons]);

  const buttonStyle = useAnimatedStyle(() => ({
    opacity: button.get(),
    transform: [{ translateX: distance * slide.get() }],
  }));
  const iconsStyle = useAnimatedStyle(() => ({ opacity: icons.get() }));
  return { buttonStyle, iconsStyle };
}
