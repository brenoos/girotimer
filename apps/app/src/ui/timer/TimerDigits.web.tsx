import { useLayoutEffect, useRef, type ComponentRef } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { useAnimatedReaction, type SharedValue } from 'react-native-reanimated';

import { fittedNumberSize } from '@/core/timer/numberSize';

import type { NumberFit } from './numberFit';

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
 * Web variant of TimerDigits: writes the text straight into the DOM node on
 * each change, so React doesn't re-render while timing. Its size goes the
 * same way: from the text's length and the room (`fit`), only smaller than the
 * layout's when the time wouldn't fit (59.99 → 1:00.00, a narrow window).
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
  const textElement = useRef<ComponentRef<typeof Text>>(null);
  /** The size last written, so a frame of the same length writes nothing. */
  const written = useRef<number | null>(null);
  const fontSize = fit?.fontSize ?? 0;
  const letterSpacing = fit?.letterSpacing ?? 0;
  const minWidth = fit?.minWidth ?? 0;
  const width = fit?.width ?? 0;

  const resize = (value: string) => {
    const node = textElement.current as unknown as HTMLElement | null;
    if (!node || fontSize <= 0) return;
    const size = fittedNumberSize(value, fontSize, width, letterSpacing);
    if (written.current === size) return;
    written.current = size;
    const scale = size / fontSize;
    // The line keeps the layout's height, so nothing around the number moves.
    node.style.fontSize = `${size}px`;
    node.style.letterSpacing = `${letterSpacing * scale}px`;
    // A minimum wider than the room would push the number past it by itself.
    node.style.minWidth = width > 0 ? `${Math.min(minWidth, width)}px` : '';
  };

  // A new room (the window resized), a new layout size, or a new text from
  // React (a time just saved, before `text` has it): measure what is shown.
  useLayoutEffect(() => {
    written.current = null;
    const node = textElement.current as unknown as HTMLElement | null;
    resize(node?.textContent ?? text.get());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialText, fontSize, letterSpacing, minWidth, width]);

  useAnimatedReaction(
    () => text.value,
    (value) => {
      const node = textElement.current as unknown as HTMLElement | null;
      if (node && node.textContent !== value) node.textContent = value;
      resize(value);
    },
    [fontSize, letterSpacing, minWidth, width],
  );

  // The color goes straight to the node too, with a CSS transition.
  useAnimatedReaction(
    () => colors[level.value] ?? colors[0]!,
    (color) => {
      const node = textElement.current as unknown as HTMLElement | null;
      if (!node) return;
      node.style.transition = 'color 150ms ease-out';
      node.style.color = color;
    },
    [colors],
  );

  return (
    <Text
      ref={textElement}
      accessibilityRole="timer"
      accessibilityLabel={accessibilityLabel}
      numberOfLines={1}
      style={style}
    >
      {initialText}
    </Text>
  );
}
