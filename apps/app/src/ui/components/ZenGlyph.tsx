import { useEffect, useRef } from 'react';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { View } from 'react-native';
import { StyleSheet, withUnistyles } from 'react-native-unistyles';

import { fading } from '../fade';

// The lotus and the stars, on the icons' 24pt grid.
const PETALS = [
  'M12 19.91C9.1 17.18 9.1 11.72 12 8.12C14.9 11.72 14.9 17.18 12 19.91Z',
  'M14.38 12.25C15.87 11.55 17.54 11.28 19.57 11.55C19.3 16.48 16.4 19.73 12 19.91',
  'M9.62 12.25C8.13 11.55 6.46 11.28 4.43 11.55C4.7 16.48 7.6 19.73 12 19.91',
];
const FILLED_PETALS = [
  'M12 7.24C15.43 11.28 15.43 17.44 12 20.44C8.57 17.44 8.57 11.28 12 7.24Z',
  'M15.52 11.55C16.93 10.93 18.42 10.67 20.36 10.84C20.1 16.39 17.81 20 13.5 20.7C15.61 18.32 16.4 14.89 15.52 11.55Z',
  'M8.48 11.55C7.07 10.93 5.58 10.67 3.64 10.84C3.9 16.39 6.19 20 10.5 20.7C8.39 18.32 7.6 14.89 8.48 11.55Z',
];
/** A four-pointed star that fills a box of two units. */
const STAR = 'M0 -1Q0.16 -0.16 1 0Q0.16 0.16 0 1Q-0.16 0.16 -1 0Q-0.16 -0.16 0 -1Z';
const GRID = 24;
/** Where the stars come out from: behind the middle petal. */
const HIDDEN = { x: 12, y: 14 };
const STARS = [
  { x: 19.4, y: 4.4, reach: 2.9 },
  { x: 4.8, y: 5.6, reach: 1.9 },
] as const;

const FILL_MS = 420;
/** The stars leave once the petals are solid enough to have hidden them. */
const STARS_AFTER_MS = 320;
const STARS_MS = 800;
const STARS_BACK_MS = 360;
/** Comes out gently and settles slowly. */
const OUT = Easing.bezier(0.25, 0.7, 0.2, 1);
const SOFT = Easing.bezier(0.4, 0, 0.2, 1);

const GraphiteSvg = withUnistyles(Svg, (theme) => ({ color: theme.colors.graphite }));
const InkSvg = withUnistyles(Svg, (theme) => ({ color: theme.colors.ink }));

/**
 * Zen mode's lotus: an outline to come in, and once in, solid petals with two
 * stars that come out from behind them. With reduced motion they only fade.
 */
export function ZenGlyph({ active, size }: { active: boolean; size: number }) {
  const reduceMotion = useReducedMotion();
  const filled = useSharedValue(active ? 1 : 0);
  const out = useSharedValue(active ? 1 : 0);
  const settled = useRef(active);

  useEffect(() => {
    if (settled.current === active) return;
    settled.current = active;
    if (active) {
      filled.set(withTiming(1, { duration: FILL_MS, easing: SOFT, ...fading }));
      out.set(
        withDelay(
          STARS_AFTER_MS,
          withTiming(1, { duration: STARS_MS, easing: OUT, ...fading }),
          fading.reduceMotion,
        ),
      );
    } else {
      out.set(withTiming(0, { duration: STARS_BACK_MS, easing: SOFT, ...fading }));
      filled.set(
        withDelay(
          STARS_AFTER_MS,
          withTiming(0, { duration: FILL_MS, easing: SOFT, ...fading }),
          fading.reduceMotion,
        ),
      );
    }
  }, [active, filled, out]);

  const outlineStyle = useAnimatedStyle(() => ({ opacity: 1 - filled.get() }));
  const filledStyle = useAnimatedStyle(() => ({ opacity: filled.get() }));

  return (
    <View style={styles.frame(size)} aria-hidden>
      {STARS.map((star) => (
        <Star key={star.x} star={star} size={size} out={out} still={reduceMotion} />
      ))}
      <Animated.View style={[styles.layer, outlineStyle]}>
        <GraphiteSvg width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`}>
          {PETALS.map((petal) => (
            <Path
              key={petal}
              d={petal}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </GraphiteSvg>
      </Animated.View>
      <Animated.View style={[styles.layer, filledStyle]}>
        <InkSvg width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`}>
          {FILLED_PETALS.map((petal) => (
            <Path key={petal} d={petal} fill="currentColor" />
          ))}
        </InkSvg>
      </Animated.View>
    </View>
  );
}

function Star({
  star,
  size,
  out,
  still,
}: {
  star: (typeof STARS)[number];
  size: number;
  out: SharedValue<number>;
  still: boolean;
}) {
  const unit = size / GRID;
  const away = { x: (HIDDEN.x - star.x) * unit, y: (HIDDEN.y - star.y) * unit };
  const starStyle = useAnimatedStyle(() => {
    const left = 1 - out.get();
    return {
      // Solid from early on: it's the petals that hide it, not its own fade.
      opacity: still ? out.get() : Math.min(1, out.get() * 4),
      transform: still
        ? []
        : [
            { translateX: away.x * left },
            { translateY: away.y * left },
            { scale: 1 - 0.6 * left },
            { rotate: `${-60 * left}deg` },
          ],
    };
  });
  const side = star.reach * 2 * unit;
  return (
    <Animated.View
      style={[
        styles.star((star.x - star.reach) * unit, (star.y - star.reach) * unit, side),
        starStyle,
      ]}
    >
      <InkSvg width={side} height={side} viewBox="-1 -1 2 2">
        <Path d={STAR} fill="currentColor" />
      </InkSvg>
    </Animated.View>
  );
}

const styles = StyleSheet.create(() => ({
  frame: (size: number) => ({ width: size, height: size }),
  layer: { position: 'absolute', top: 0, left: 0 },
  star: (left: number, top: number, side: number) => ({
    position: 'absolute',
    left,
    top,
    width: side,
    height: side,
  }),
}));
