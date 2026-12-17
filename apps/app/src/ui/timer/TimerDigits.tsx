import { PixelRatio, TextInput, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { fittedNativeNumberLayout, type NativeNumberLayout } from '@/core/timer/numberSize';

import { fading } from '../fade';
import { motion } from '../tokens';
import type { NumberFit } from './numberFit';

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

type TimerDigitsProperties = {
  text: SharedValue<string>;
  /** First text to show; later updates come from `text` without re-rendering. */
  initialText: string;
  style: StyleProp<TextStyle>;
  /** Which of `colors` the number takes (inspection: normal, past 8 s, past 12 s). */
  level: SharedValue<number>;
  colors: readonly string[];
  accessibilityLabel?: string;
  /** The layout's type and the room it has: a longer time shrinks to fit. */
  fit?: NumberFit;
};

/**
 * The running number. Native: a read-only TextInput whose text is set from
 * the UI thread every frame, so the React tree never re-renders while timing.
 * Its size follows the same pure rule as web (`fittedNativeNumberLayout`) on
 * the UI thread, updating only when the computed size or minimum width changes
 * while keeping the token's `lineHeight` untouched.
 */
export function TimerDigits({
  text,
  initialText,
  style,
  level,
  colors,
  accessibilityLabel,
  fit,
}: TimerDigitsProperties) {
  const hasFit = fit !== undefined && fit.fontSize > 0;
  const fontSize = fit?.fontSize ?? 0;
  const letterSpacing = fit?.letterSpacing ?? 0;
  const minWidth = fit?.minWidth ?? 0;
  const width = fit?.width ?? 0;
  const scale = fit?.scale ?? 1;
  const pixelRatio = PixelRatio.get();

  const layout = useSharedValue<NativeNumberLayout>(
    hasFit
      ? fittedNativeNumberLayout(
          initialText,
          fontSize,
          width,
          letterSpacing,
          minWidth,
          scale,
          pixelRatio,
        )
      : { fontSize: 0, letterSpacing: 0, minWidth: 0 },
  );

  useAnimatedReaction(
    () =>
      hasFit
        ? fittedNativeNumberLayout(
            text.get(),
            fontSize,
            width,
            letterSpacing,
            minWidth,
            scale,
            pixelRatio,
          )
        : null,
    (nextLayout) => {
      if (!nextLayout) return;
      const current = layout.get();
      if (
        current.fontSize !== nextLayout.fontSize ||
        current.minWidth !== nextLayout.minWidth ||
        current.letterSpacing !== nextLayout.letterSpacing
      ) {
        layout.set(nextLayout);
      }
    },
    [hasFit, fontSize, letterSpacing, minWidth, width, scale, pixelRatio],
  );

  const animatedProperties = useAnimatedProps(() => {
    const value = text.get();
    // `text` is the native prop TextInput reads; it is not in the TS types.
    return { text: value, defaultValue: value } as object;
  });
  const colorStyle = useAnimatedStyle(() => ({
    color: withTiming(colors[level.get()] ?? colors[0]!, { duration: motion.quick, ...fading }),
  }));
  // Keep the layout's token `lineHeight` untouched so what sits below never moves.
  const fitStyle = useAnimatedStyle(() => {
    if (!hasFit) return {};
    const current = layout.get();
    return {
      fontSize: current.fontSize,
      letterSpacing: current.letterSpacing,
      minWidth: current.minWidth,
    };
  });

  // Touches go through to the timer's area. The gesture handler reads
  // `pointerEvents` from views, not from a text field: on Android holding the
  // field begins a text selection, and the touch that would start the timer is
  // cancelled.
  return (
    <View pointerEvents="none" collapsable={false}>
      <AnimatedTextInput
        editable={false}
        pointerEvents="none"
        underlineColorAndroid="transparent"
        caretHidden
        // Already the largest text on screen: the system's text size would only cut it.
        allowFontScaling={false}
        accessibilityRole="timer"
        accessibilityLabel={accessibilityLabel}
        defaultValue={initialText}
        animatedProps={animatedProperties}
        style={[style, colorStyle, fitStyle]}
      />
    </View>
  );
}
