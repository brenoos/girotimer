import { useLayoutEffect } from 'react';
import { Pressable } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import { formatSolve, type Precision } from '@/core/format/time';
import type { ListedSolve } from '@/db/schema';

import { Text } from '../components/Text';
import { fading } from '../fade';
import { highlighted, type PressState } from '@/ui/press';

/** A solve this recent arrives with a short motion; older ones just appear. */
const FRESH_MS = 1500;
/** It waits for the desk's columns to be back, then shows early and settles for longer. */
const ARRIVAL_DELAY_MS = 80;
const FADE_MS = 500;
const SETTLE_MS = 800;
const FADE_EASING = Easing.bezier(0.25, 0.46, 0.45, 0.94);
/** A soft start, so the move is seen once the card is, and a long, quiet stop. */
const SETTLE_EASING = Easing.bezier(0.3, 0.1, 0.2, 1);
const DROP = 14;
const START_SCALE = 0.95;

/** A type size for which a time this long fits the narrowest card. */
function webTimeSize(length: number): number {
  if (length <= 6) return 22;
  if (length === 7) return 19;
  if (length === 8) return 17;
  return 14;
}

/** Best time in the session color, worst time in the worst color. */
export type Mark = 'best' | 'worst' | null;

type SolveCardProperties = {
  solve: ListedSolve;
  mark: Mark;
  precision: Precision;
  /** Set while selecting several solves: whether this one is in the selection. */
  selected?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
};

/**
 * One solve in the Times grid: just the time, centered. Selected cards get a
 * ring. A solve that was just timed fades in and settles gently into its place
 * from slightly above and slightly smaller, so the eye finds it. With reduced
 * motion it only fades.
 */
export function SolveCard({
  solve,
  mark,
  precision,
  selected,
  onPress,
  onLongPress,
}: SolveCardProperties) {
  const label = formatSolve(solve.timeMs, solve.penalty, precision);
  const tone =
    mark === 'best'
      ? 'good'
      : mark === 'worst'
        ? 'bad'
        : solve.penalty === 'dnf'
          ? 'graphite'
          : 'ink';
  const selecting = selected !== undefined;

  // Keyed by solve: the list recycles cards, so a card can receive the new
  // solve without mounting again. Set before paint, so it never flashes.
  const reduceMotion = useReducedMotion();
  const visible = useSharedValue(1);
  const settled = useSharedValue(1);
  useLayoutEffect(() => {
    if (Date.now() - solve.createdAt > FRESH_MS) {
      // A recycled card may have been on its way in.
      visible.set(1);
      settled.set(1);
      return;
    }
    visible.set(0);
    settled.set(reduceMotion ? 1 : 0);
    const frame = requestAnimationFrame(() => {
      visible.set(
        withDelay(
          ARRIVAL_DELAY_MS,
          withTiming(1, { duration: FADE_MS, easing: FADE_EASING, ...fading }),
          fading.reduceMotion,
        ),
      );
      settled.set(
        withDelay(ARRIVAL_DELAY_MS, withTiming(1, { duration: SETTLE_MS, easing: SETTLE_EASING })),
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [solve.id, solve.createdAt, visible, settled, reduceMotion]);
  const arrivalStyle = useAnimatedStyle(() => {
    const left = 1 - settled.get();
    return {
      opacity: visible.get(),
      transform: [{ translateY: left * -DROP }, { scale: 1 - left * (1 - START_SCALE) }],
    };
  });

  return (
    <Animated.View style={arrivalStyle}>
      <Pressable
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityLabel={label}
        aria-checked={selecting ? selected : undefined}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        style={(state: PressState) => styles.card(highlighted(state), selected === true)}
      >
        <Text
          tabular
          numberOfLines={1}
          adjustsFontSizeToFit
          tone={tone}
          style={styles.time(label.length)}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: (pressed: boolean, selected: boolean) => ({
    height: 64,
    paddingHorizontal: theme.space.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    // Always 2pt, so selecting doesn't shift the text.
    borderWidth: 2,
    borderColor: selected ? theme.stickers.blue.text : 'transparent',
    backgroundColor: pressed ? theme.colors.wash : theme.colors.surface,
  }),
  time: (length: number) => ({
    fontFamily: theme.fonts.semibold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    textAlign: 'center',
    // The browser doesn't shrink text to fit.
    _web: { fontSize: webTimeSize(length) },
  }),
}));
