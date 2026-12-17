import { useTranslation } from 'react-i18next';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { StyleSheet, withUnistyles } from 'react-native-unistyles';
import { useEffect } from 'react';

import type { TimerState } from '@/core/timer/machine';

import { Text } from '../components/Text';
import { fading } from '../fade';
import { fieldLine } from '../timer/fieldLine';
import { TimerDigits } from '../timer/TimerDigits';
import { motion } from '../tokens';

const ThemedDigits = withUnistyles(TimerDigits, (theme) => ({
  colors: [theme.colors.ink, theme.good.text],
}));

/** The timer's number, as it is on the timer: with the time hidden, a word while it runs. */
export function TrainDigits({
  text,
  initialText,
  state,
  best,
  hideTime,
  stage,
}: {
  text: SharedValue<string>;
  initialText: string;
  state: SharedValue<TimerState>;
  /** Wears the session's color. */
  best: boolean;
  hideTime: boolean;
  stage: boolean;
}) {
  const { t: translate } = useTranslation();
  const reduceMotion = useReducedMotion();
  const isBest = useSharedValue(best);
  useEffect(() => isBest.set(best), [best, isBest]);
  const level = useDerivedValue<number>(() => {
    const { phase } = state.get();
    return isBest.get() && (phase === 'idle' || phase === 'stopping') ? 1 : 0;
  });
  const digitsStyle = useAnimatedStyle(() => {
    const { phase } = state.get();
    // At once, so not a frame of the time shows.
    if (hideTime && phase === 'running') return { opacity: 0, transform: [{ scale: 1 }] };
    return {
      opacity: withTiming(phase === 'holding' ? 0.35 : 1, { duration: motion.quick, ...fading }),
      transform: [
        {
          scale: withTiming(phase === 'ready' && !reduceMotion ? 1.02 : 1, {
            duration: motion.quick,
          }),
        },
      ],
    };
  });
  const wordStyle = useAnimatedStyle(() => ({
    opacity:
      hideTime && state.get().phase === 'running'
        ? withTiming(1, { duration: motion.quick, ...fading })
        : 0,
  }));
  return (
    <Animated.View>
      <Animated.View style={digitsStyle}>
        <ThemedDigits
          text={text}
          initialText={initialText}
          level={level}
          style={stage ? styles.digitsStage : styles.digits}
          accessibilityLabel={translate('training.time')}
        />
      </Animated.View>
      <Animated.View style={[styles.wordFrame, wordStyle]} pointerEvents="none" aria-hidden>
        <Text
          numberOfLines={1}
          allowFontScaling={false}
          style={stage ? styles.wordStage : styles.word}
        >
          {translate('timer.running')}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create((theme) => ({
  digits: {
    ...theme.type.timer,
    fontVariant: ['tabular-nums'],
    color: theme.colors.ink,
    textAlign: 'center',
    padding: 0,
    minWidth: 280,
  },
  digitsStage: {
    ...theme.type.timerDesk,
    ...fieldLine(theme.type.timerDesk),
    fontVariant: ['tabular-nums'],
    color: theme.colors.ink,
    textAlign: 'center',
    padding: 0,
    minWidth: 420,
  },
  wordFrame: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  word: { fontFamily: theme.fonts.semibold, fontSize: 64, lineHeight: 72, letterSpacing: -2 },
  wordStage: {
    fontFamily: theme.fonts.semibold,
    fontSize: 112,
    lineHeight: 128,
    letterSpacing: -4,
  },
}));
