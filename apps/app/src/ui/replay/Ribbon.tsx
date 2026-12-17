import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import type { Playback } from '@/core/replay/playback';
import type { Replay } from '@/core/replay/timeline';
import {
  RIBBON_CELL,
  RIBBON_STEP,
  ribbonOffset,
  ribbonWidth,
  ribbonWindow,
} from '@/core/replay/track';

import { Text } from '../components/Text';
import { usePlaybackState } from './usePlayback';

const HEIGHT = 34;
const SLIDE_MS = 90;

/** The turns in a line, the last one made in the middle, in ink. It slides from one to the next. */
export function Ribbon({ replay, playback }: { replay: Replay; playback: Playback }) {
  const made = usePlaybackState(playback, (state) => state.position.made);
  const [width, setWidth] = useState(0);
  const offset = useSharedValue(ribbonOffset(made));
  const previous = useRef(made);
  useEffect(() => {
    const step = made - previous.current;
    previous.current = made;
    const target = ribbonOffset(made);
    const slides = step === 1 || step === -1 || (step > 0 && playback.getState().playing);
    offset.set(slides ? withTiming(target, { duration: SLIDE_MS, easing: Easing.linear }) : target);
  }, [made, offset, playback]);
  const slideStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));

  const shownWidth = ribbonWidth(width);
  const { first, end } = ribbonWindow(replay.moves.length, made, shownWidth);
  return (
    <View
      style={styles.frame}
      aria-hidden
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 ? (
        <View style={styles.window(shownWidth)}>
          <Animated.View style={[styles.strip((shownWidth - RIBBON_CELL) / 2), slideStyle]}>
            {replay.moves.slice(first, end).map((move, shown) => {
              const index = first + shown;
              return (
                <View key={index} style={styles.cell(index * RIBBON_STEP, index === made - 1)}>
                  <Text style={styles.move(index === made - 1, index < made)} numberOfLines={1}>
                    {move}
                  </Text>
                </View>
              );
            })}
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  frame: { height: HEIGHT, marginTop: theme.space.sm },
  window: (width: number) => ({ alignSelf: 'center', width, height: HEIGHT, overflow: 'hidden' }),
  strip: (left: number) => ({
    position: 'absolute',
    top: 0,
    left,
    width: RIBBON_CELL,
    height: HEIGHT,
  }),
  cell: (left: number, last: boolean) => ({
    position: 'absolute',
    top: 0,
    left,
    width: RIBBON_CELL,
    height: HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: last ? theme.colors.ink : 'transparent',
  }),
  move: (last: boolean, made: boolean) => ({
    fontFamily: theme.fonts.semibold,
    fontSize: 22,
    lineHeight: 28,
    color: last ? theme.colors.paper : made ? theme.colors.markQuiet : theme.colors.ink,
  }),
}));
