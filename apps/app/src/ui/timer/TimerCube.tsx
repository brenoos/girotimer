import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import { CubeView } from '@/ui/cube/CubeView';
import { useCubeOrientation, useLiveCube } from '@/ui/cube/useLiveCube';

import { fading } from '../fade';
import { motion } from '../tokens';

/** A square on the timer's screen, by its center. */
export type CubeSpot = { x: number; y: number; size: number };

const TRAVEL_MS = 420;
const EASING = Easing.bezier(0.2, 0.8, 0.2, 1);
/** Once it is away, it only shows how it was left. */
const AWAY_OPACITY = 0.35;

/**
 * The connected cube on the timer. It goes from place to place by itself: in
 * the corner, on the stage while it is scrambled, under the number (or in its
 * place) while it is solved.
 */
export function TimerCube({
  spot,
  size,
  shown,
  touchable,
  away,
  label,
}: {
  spot: CubeSpot;
  /** The size it is drawn at: the largest it gets. */
  size: number;
  shown: boolean;
  touchable: boolean;
  away: boolean;
  label: string;
}) {
  const cube = useLiveCube();
  const inFront = useIsFocused();
  const orientation = useCubeOrientation(shown && inFront);
  const reduceMotion = useReducedMotion();
  const { x, y } = spot;
  const scale = spot.size / size;

  const opacity = useSharedValue(shown ? 1 : 0);
  const place = useSharedValue({ x, y, scale });
  const was = useRef({ shown, x, y, scale });

  useEffect(() => {
    const previous = was.current;
    was.current = { shown, x, y, scale };
    const moved = previous.x !== x || previous.y !== y || previous.scale !== scale;
    const target = { x, y, scale };
    if (!shown) {
      // It leaves from where it is; the place comes with the next showing.
      opacity.set(withTiming(0, { duration: motion.quick, ...fading }));
      return;
    }
    if (moved && previous.shown && !reduceMotion) {
      place.set(withTiming(target, { duration: TRAVEL_MS, easing: EASING }));
    } else {
      if (moved && reduceMotion) opacity.set(0);
      place.set(target);
    }
    opacity.set(withTiming(away ? AWAY_OPACITY : 1, { duration: motion.base, ...fading }));
  }, [shown, x, y, scale, away, reduceMotion, opacity, place]);

  const frameStyle = useAnimatedStyle(() => {
    const at = place.get();
    return {
      opacity: opacity.get(),
      transform: [
        { translateX: at.x - size / 2 },
        { translateY: at.y - size / 2 },
        { scale: at.scale },
      ],
    };
  });

  return (
    <Animated.View
      style={[styles.frame, { width: size, height: size }, frameStyle]}
      pointerEvents={shown && touchable ? 'auto' : 'none'}
      aria-hidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
    >
      <CubeView motion={cube} size={size} label={label} orientation={orientation} />
    </Animated.View>
  );
}

const styles = StyleSheet.create(() => ({
  frame: { position: 'absolute', left: 0, top: 0 },
}));
