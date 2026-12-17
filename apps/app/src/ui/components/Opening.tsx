import { useCallback, useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';
import { scheduleOnRN } from 'react-native-worklets';

import { lockupGeometry, seatTravel } from '@/core/brand/lockup';
import { useOpening } from '@/state/opening';

import { fading } from '../fade';
import '../openingKeys';
import { motion } from '../tokens';
import { Mark, MarkFace, MarkHands } from './Mark';
import { Text } from './Text';

/** The same size and place as the splash screen's image (app.json), which this takes over from. */
const SIZE = 120;
/** The mark's side once the name is beside it. */
const SETTLED_SIZE = 72;
const lockup = lockupGeometry(SIZE, SETTLED_SIZE);
/** Room for the last letter: a system may measure the name a little wider. */
const NAME_BOX = Math.ceil(lockup.nameWidth) + 4;

// Each step starts before the one before it ends: 980 ms in all on a phone.
const TURN_MS = 520;
const MOVE_AFTER_MS = 220;
const MOVE_MS = 400;
const NAME_AFTER_MS = 280;
const NAME_MS = 200;
const FADE_AFTER_MS = 820;
const FADE_MS = 160;
// On the desk the mark and the name go on to the top of the shelf.
const SEAT_AFTER_MS = 700;
const SEAT_MS = 460;
const PAGE_AFTER_MS = 900;
const PAGE_MS = 260;
// Reduced motion: one fades out, the other in, and then into the app.
const SWAP_MS = 280;
const SWAP_FADE_AFTER_MS = 520;
/** Whatever happens to the animations, it's gone by then: it must never hold the app. */
const LONGEST_MS = 2500;

/** Starts slowly and settles softly. */
const MOVE_EASING = Easing.bezier(0.4, 0, 0.1, 1);

/**
 * Over the app while it loads: the mark with its hands a quarter turn back,
 * as in the splash screen. Once there is something to show, the hands turn to
 * 3:00 while the mark steps left, shrinks and uncovers the name beside it.
 * Then the app appears under them; on the desk they move to the top of the
 * shelf, where they live (`seated`). Until it's gone it holds every touch and
 * key, so nothing opens over it.
 */
export function Opening({ ready, seated }: { ready: boolean; seated: boolean }) {
  const reduceMotion = useReducedMotion();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const turn = useSharedValue(-90);
  const moved = useSharedValue(0);
  const name = useSharedValue(0);
  const swapped = useSharedValue(0);
  const seating = useSharedValue(0);
  const travel = useSharedValue({ x: 0, y: 0, scale: 1 });
  const page = useSharedValue(1);
  const opacity = useSharedValue(1);
  const [gone, setGone] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    const { setShowing } = useOpening.getState();
    setShowing(true);
    return () => setShowing(false);
  }, []);

  const finish = useCallback(() => {
    const { setFlying, setShowing, setEnded } = useOpening.getState();
    // In the same paint the shelf shows its own and these leave.
    setFlying(false);
    setGone(true);
    setShowing(false);
    setEnded();
  }, []);

  useEffect(() => {
    if (!ready || gone) return;
    const timer = setTimeout(finish, LONGEST_MS);
    return () => clearTimeout(timer);
  }, [ready, gone, finish]);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    const { seat, setFlying } = useOpening.getState();

    const fadeAway = (delay: number) => {
      opacity.set(
        withDelay(
          delay,
          withTiming(0, { duration: FADE_MS, ...fading }, (finished) => {
            if (finished) scheduleOnRN(finish);
          }),
          fading.reduceMotion,
        ),
      );
    };

    // After this task, when the animations below are on their way.
    useOpening.getState().setStarted();

    if (reduceMotion) {
      swapped.set(withTiming(1, { duration: SWAP_MS, ...fading }));
      fadeAway(SWAP_FADE_AFTER_MS);
      return;
    }

    turn.set(withTiming(0, { duration: TURN_MS, easing: Easing.bezier(...motion.turnCurve) }));
    moved.set(withDelay(MOVE_AFTER_MS, withTiming(1, { duration: MOVE_MS, easing: MOVE_EASING })));
    name.set(withDelay(NAME_AFTER_MS, withTiming(1, { duration: NAME_MS })));

    if (!seated || !seat) {
      fadeAway(FADE_AFTER_MS);
      return;
    }
    seat.measureInWindow((x, y, size) => {
      if (!size) {
        fadeAway(FADE_AFTER_MS);
        return;
      }
      setFlying(true);
      travel.set(seatTravel(lockup, { x, y, size }, { width: windowWidth, height: windowHeight }));
      page.set(withDelay(PAGE_AFTER_MS, withTiming(0, { duration: PAGE_MS, ...fading })));
      seating.set(
        withDelay(
          SEAT_AFTER_MS,
          withTiming(1, { duration: SEAT_MS, easing: MOVE_EASING }, (finished) => {
            if (finished) scheduleOnRN(finish);
          }),
        ),
      );
    });
  }, [
    ready,
    seated,
    reduceMotion,
    windowWidth,
    windowHeight,
    turn,
    moved,
    name,
    swapped,
    seating,
    travel,
    page,
    opacity,
    finish,
  ]);

  const coverStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const pageStyle = useAnimatedStyle(() => ({ opacity: page.get() }));
  const stageStyle = useAnimatedStyle(() => {
    const { x, y, scale } = travel.get();
    const progress = seating.get();
    return {
      transform: [
        { translateX: x * progress },
        { translateY: y * progress },
        { scale: 1 + (scale - 1) * progress },
      ],
    };
  });
  const markStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -lockup.markShift * moved.get() },
      { scale: 1 - (1 - lockup.markScale) * moved.get() },
    ],
  }));
  const handsStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  // The box follows the mark's edge and the name stays still inside it, so it
  // is uncovered from left to right.
  const nameBoxStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (lockup.edgeShift - NAME_BOX) * (1 - moved.get()) }],
  }));
  const nameStyle = useAnimatedStyle(() => ({
    opacity: name.get(),
    transform: [{ translateX: NAME_BOX * (1 - moved.get()) }],
  }));
  // One after the other: at once, two marks would overlap halfway.
  const waitingStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - 2 * swapped.get()) }));
  const settledStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 2 * swapped.get() - 1) }));

  if (gone) return null;
  return (
    <Animated.View style={[styles.cover, coverStyle]} pointerEvents="auto" aria-hidden>
      <Animated.View style={[styles.page, pageStyle]} />
      {reduceMotion ? (
        <View style={styles.stage}>
          <Animated.View style={[styles.mark, waitingStyle]}>
            <Mark size={SIZE} tone="brand" turn={-1} />
          </Animated.View>
          <Animated.View style={[styles.mark, settledStyle]}>
            <View style={styles.settledMark}>
              <Mark size={SETTLED_SIZE} tone="brand" />
            </View>
            <View style={styles.nameBox}>
              <Name />
            </View>
          </Animated.View>
        </View>
      ) : (
        <Animated.View style={[styles.stage, stageStyle]}>
          <Animated.View style={[styles.nameBox, nameBoxStyle]}>
            <Animated.View style={nameStyle}>
              <Name />
            </Animated.View>
          </Animated.View>
          <Animated.View style={[styles.mark, markStyle]}>
            <MarkFace size={SIZE} whole />
            <Animated.View style={[styles.mark, handsStyle]}>
              <MarkHands size={SIZE} tone="brand" />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

/** It must fit the mark, so it doesn't follow the system's text size. */
function Name() {
  return (
    <Text variant="title" numberOfLines={1} allowFontScaling={false} style={styles.name}>
      Giro
    </Text>
  );
}

const fill = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

const styles = StyleSheet.create((theme) => ({
  cover: { ...fill, alignItems: 'center', justifyContent: 'center' },
  page: { ...fill, backgroundColor: theme.colors.paper },
  stage: { width: SIZE, height: SIZE },
  mark: { position: 'absolute', top: 0, left: 0, width: SIZE, height: SIZE },
  settledMark: {
    position: 'absolute',
    top: lockup.nameTop,
    left: lockup.nameTop - lockup.markShift,
  },
  nameBox: {
    position: 'absolute',
    top: lockup.nameTop,
    left: lockup.nameLeft,
    width: NAME_BOX,
    height: SETTLED_SIZE,
    overflow: 'hidden',
  },
  name: {
    fontSize: lockup.fontSize,
    lineHeight: SETTLED_SIZE,
    letterSpacing: lockup.letterSpacing,
  },
}));
