import { useRef, useState, type ComponentRef } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet as RNStyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';
import { scheduleOnRN } from 'react-native-worklets';

import type { PuzzleId } from '@/core/scramble';

import { useLayer } from '../components/layers';
import { fading } from '../fade';
import { space } from '../tokens';
import { useModalOrientations } from '../turning';
import { CubePreview } from './CubePreview';

type Frame = { left: number; top: number; width: number; height: number };

const DURATION = 320;
const EASING = Easing.bezier(0.2, 0.8, 0.2, 1);
const MAXIMUM_WIDTH = 440;
const BACKDROP_OPACITY = 0.94;

/**
 * The scramble preview. Tapping it lifts it out of the screen: it grows from
 * where it sits to the center while the rest of the app fades behind it.
 * Tapping again shrinks it back into place.
 */
export function ZoomablePreview({
  scramble,
  puzzle,
  width,
  openLabel,
  closeLabel,
}: {
  scramble: string | null;
  puzzle: PuzzleId;
  width: number;
  openLabel: string;
  closeLabel: string;
}) {
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const [origin, setOrigin] = useState<Frame | null>(null);
  const progress = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const window = useWindowDimensions();
  const orientations = useModalOrientations();
  // Over the timer like a sheet: Space doesn't start a solve under it, nor do
  // the last solve's keys or zen's act there.
  useLayer(origin !== null);

  const open = () => {
    if (!scramble) return;
    anchor.current?.measureInWindow((left, top, width, height) => {
      setOrigin({ left, top, width, height });
      progress.set(withTiming(1, { duration: DURATION, easing: EASING, ...fading }));
    });
  };

  const close = () => {
    progress.set(
      withTiming(0, { duration: DURATION, easing: EASING, ...fading }, (finished) => {
        if (finished) scheduleOnRN(setOrigin, null);
      }),
    );
  };

  // Final size: as wide as the screen allows, keeping the preview's shape.
  const target = origin
    ? (() => {
        const finalWidth = Math.min(
          window.width - 2 * space.xl,
          ((window.height - 2 * space.xl) * origin.width) / origin.height,
          MAXIMUM_WIDTH,
        );
        const finalHeight = (finalWidth * origin.height) / origin.width;
        return {
          left: (window.width - finalWidth) / 2,
          top: (window.height - finalHeight) / 2,
          width: finalWidth,
          height: finalHeight,
        };
      })()
    : null;

  // The app stays faintly visible behind, like a sheet over the timer.
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.get() * BACKDROP_OPACITY }));

  const cardStyle = useAnimatedStyle(() => {
    if (!origin || !target) return {};
    // With reduced motion it only fades, at its final size.
    if (reduceMotion) return { opacity: progress.get(), transform: [] };
    const amount = progress.get();
    // Move between the two centers and scale between the two widths.
    const shiftX = origin.left + origin.width / 2 - (target.left + target.width / 2);
    const shiftY = origin.top + origin.height / 2 - (target.top + target.height / 2);
    const startScale = origin.width / target.width;
    return {
      opacity: 1,
      transform: [
        { translateX: interpolate(amount, [0, 1], [shiftX, 0]) },
        { translateY: interpolate(amount, [0, 1], [shiftY, 0]) },
        { scale: interpolate(amount, [0, 1], [startScale, 1]) },
      ],
    };
  });

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={openLabel}
        disabled={!scramble}
        onPress={open}
        style={({ pressed }) => ({ opacity: origin && !reduceMotion ? 0 : pressed ? 0.7 : 1 })}
      >
        <View ref={anchor} collapsable={false}>
          <CubePreview scramble={scramble} puzzle={puzzle} width={width} />
        </View>
      </Pressable>

      <Modal
        visible={origin !== null}
        transparent
        animationType="none"
        supportedOrientations={orientations}
        onRequestClose={close}
      >
        <Pressable
          style={RNStyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={close}
        >
          <Animated.View style={[styles.backdrop, backdropStyle]} />
          {target ? (
            <Animated.View
              pointerEvents="none"
              style={[
                { position: 'absolute', left: target.left, top: target.top, width: target.width },
                cardStyle,
              ]}
            >
              <CubePreview scramble={scramble} puzzle={puzzle} width={target.width} />
            </Animated.View>
          ) : null}
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  // The app recedes behind the paper color instead of a black scrim.
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: theme.colors.paper,
  },
}));
