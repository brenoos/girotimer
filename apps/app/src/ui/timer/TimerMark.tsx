import { Platform, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import type { TimerState } from '@/core/timer/machine';

import { MarkFace, MarkHands } from '../components/Mark';
import { fading } from '../fade';
import { motion } from '../tokens';

const SIZE = 36;
/** A smart timer decides when it's ready: a steady turn that ends around then. */
const DEVICE_HOLD_MS = 550;
const HOLD_EASING = Easing.bezier(0.4, 0, 0.6, 1);

/**
 * While the solve runs the hands go round without stopping, like a second
 * hand in more of a hurry: company while the time runs, also when it is
 * hidden.
 */
const ROUND_MS = 1700;
/** With reduced motion the hands dim and come back instead, this far. */
const DIMMED = 0.35;
const DIM_MS = 1300;
const DIM_EASING = Easing.inOut(Easing.quad);

const breath = (opacity: number) => {
  'worklet';
  return withTiming(opacity, { duration: DIM_MS, easing: DIM_EASING, ...fading });
};

/**
 * Under the number from the hold to the end of the solve. Held, the mark's
 * hands make a quarter turn and, once ready, take the mark's own blue, whatever
 * the session (it is Giro's mark, not the session's): it says "ready" by shape
 * and place, so it doesn't depend on telling colors apart. While the solve runs
 * they keep going round.
 */
export function TimerMark({ state, holdMs }: { state: SharedValue<TimerState>; holdMs: number }) {
  const reduceMotion = useReducedMotion();
  const turn = useSharedValue(-90);
  const shown = useSharedValue(0);
  const ready = useSharedValue(0);
  const dim = useSharedValue(1);
  const duration = holdMs || DEVICE_HOLD_MS;

  useAnimatedReaction(
    () => state.get().phase,
    (phase, previous) => {
      if (phase === previous) return;
      const quick = { duration: motion.quick, ...fading };
      if (phase === 'holding') {
        ready.set(0);
        dim.set(1);
        shown.set(withTiming(1, quick));
        // Always from the start: a hold right after a solve may come before
        // the last one finished fading away.
        turn.set(
          reduceMotion
            ? 0
            : withSequence(
                withTiming(-90, { duration: 0 }),
                withTiming(0, { duration, easing: HOLD_EASING }),
              ),
        );
      } else if (phase === 'ready') {
        shown.set(withTiming(1, quick));
        turn.set(reduceMotion ? 0 : withTiming(0, quick));
        ready.set(withTiming(1, quick));
      } else if (phase === 'running') {
        shown.set(withTiming(1, quick));
        ready.set(withTiming(1, quick));
        if (reduceMotion) {
          turn.set(0);
          dim.set(
            withRepeat(
              withSequence(fading.reduceMotion, breath(DIMMED), breath(1)),
              -1,
              false,
              undefined,
              fading.reduceMotion,
            ),
          );
        } else {
          // Wherever the hold left them, they first reach 3:00. A whole round
          // later they are back there, so starting over doesn't show.
          const startOver = withTiming(0, { duration: 0 });
          const round = withTiming(360, { duration: ROUND_MS, easing: Easing.linear });
          turn.set(
            withSequence(withTiming(0, quick), withRepeat(withSequence(startOver, round), -1)),
          );
        }
      } else {
        shown.set(withTiming(0, quick));
        // The hands stop where they are, and fade away there.
        cancelAnimation(turn);
        cancelAnimation(dim);
      }
    },
    // Native follows what the worklets read by itself, and warns about a list.
    Platform.OS === 'web' ? [duration, reduceMotion] : undefined,
  );

  const shownStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.get() }));
  const turnStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  const readyStyle = useAnimatedStyle(() => ({ opacity: ready.get() }));
  const waitingStyle = useAnimatedStyle(() => ({ opacity: 1 - ready.get() }));

  return (
    <Animated.View style={[styles.frame, shownStyle]} pointerEvents="none" aria-hidden>
      <View>
        <MarkFace size={SIZE} whole />
        <Animated.View style={[styles.hands, turnStyle]}>
          <Animated.View style={[styles.hands, waitingStyle]}>
            <MarkHands size={SIZE} tone="ink" />
          </Animated.View>
          <Animated.View style={[styles.hands, readyStyle]}>
            {/* Under the hands that dim: the stickers must not show through them. */}
            {reduceMotion ? <MarkHands size={SIZE} tone="quiet" /> : null}
            <Animated.View style={[styles.hands, dimStyle]}>
              <MarkHands size={SIZE} tone="brand" />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create(() => ({
  frame: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hands: { position: 'absolute', width: SIZE, height: SIZE },
}));
