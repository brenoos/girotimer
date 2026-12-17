import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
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

import { useFocusMode } from '@/state/focus';
import { useNotice, type Notice } from '@/state/notice';
import { useZen } from '@/state/zen';
import { usePhoneLying } from '@/ui/desk/shape';

import { fading } from '../fade';
import { motion } from '../tokens';
import { Icon } from './Icon';
import { MarkFace, MarkHands } from './Mark';
import { Text } from './Text';

const VISIBLE_MS = 2800;
const ENTER_MS = 420;
const LEAVE_MS = 240;
/** It comes in a little past its place and settles. */
const ENTER_EASING = Easing.bezier(0.2, 1.15, 0.35, 1);
const LEAVE_EASING = Easing.bezier(0.3, 0, 1, 1);
/** The mark's hands turn once the notice is nearly in place. */
const TURN_DELAY_MS = 160;
const TRAVEL = 96;
const MARK = 22;

/**
 * Short notices at the top: bests and confirmations. One comes in, stays a
 * moment and leaves; a newer one waits for it to leave. Starting a solve or
 * zen mode, or laying a phone down, sends it away, and it never takes a touch.
 */
export function NoticeHost() {
  const notice = useNotice((store) => store.notice);
  const dismiss = useNotice((store) => store.dismiss);
  const timing = useFocusMode((store) => store.active);
  const zen = useZen((store) => store.active);
  const onTimer = usePathname() === '/';
  const phoneLying = usePhoneLying();
  // As in zen mode: on a phone lying down it would cover the scramble.
  const lying = onTimer && phoneLying;
  const reduceMotion = useReducedMotion();
  /** The one on screen, kept while it leaves. */
  const [shown, setShown] = useState<Notice | null>(null);
  const progress = useSharedValue(0);
  const opacity = useSharedValue(0);
  const turn = useSharedValue(-90);

  useEffect(() => {
    if (timing || zen) dismiss();
  }, [timing, zen, dismiss]);

  useEffect(() => {
    if (lying && notice) dismiss();
  }, [lying, notice, dismiss]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => dismiss(notice.id), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [notice, dismiss]);

  // In: only once nothing else is on screen. Out: whatever is there leaves first.
  if (notice && !shown && !lying) setShown(notice);
  const leaving = shown !== null && shown.id !== notice?.id;

  useEffect(() => {
    if (!shown) return;
    if (leaving) {
      const gone = (finished?: boolean) => {
        'worklet';
        if (finished) scheduleOnRN(setShown, null);
      };
      const leave = { duration: reduceMotion ? motion.quick : LEAVE_MS, easing: LEAVE_EASING };
      progress.set(withTiming(0, leave));
      opacity.set(withTiming(0, { ...leave, ...fading }, gone));
      return;
    }
    // Placed first and animated on the next frame: an animation that starts
    // as the view mounts may not run on web.
    progress.set(0);
    opacity.set(0);
    turn.set(reduceMotion ? 0 : -90);
    const frame = requestAnimationFrame(() => {
      progress.set(withTiming(1, { duration: ENTER_MS, easing: ENTER_EASING }));
      opacity.set(withTiming(1, { duration: motion.quick, ...fading }));
      turn.set(
        withDelay(
          TURN_DELAY_MS,
          withTiming(0, { duration: ENTER_MS, easing: Easing.bezier(...motion.turnCurve) }),
        ),
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, leaving, reduceMotion, progress, opacity, turn]);

  const pillStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: reduceMotion
      ? []
      : [{ translateY: (progress.get() - 1) * TRAVEL }, { scale: 0.94 + 0.06 * progress.get() }],
  }));
  const handsStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));

  if (!shown) return null;
  return (
    <View style={styles.anchor} pointerEvents="none">
      <Animated.View
        style={[styles.pill, pillStyle]}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
      >
        {shown.kind === 'record' ? (
          <View>
            <MarkFace size={MARK} whole />
            <Animated.View style={[styles.hands, handsStyle]}>
              <MarkHands size={MARK} />
            </Animated.View>
          </View>
        ) : (
          <Icon
            name={shown.kind === 'bluetooth' ? 'bluetooth' : 'check'}
            tone={shown.kind === 'bluetooth' ? 'bluetooth' : 'ink'}
            size={20}
            active
          />
        )}
        <Text variant="body" numberOfLines={1} style={styles.text}>
          {shown.text}
        </Text>
        {shown.value ? (
          <Text variant="bodyStrong" tone="good" tabular>
            {shown.value}
          </Text>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create((theme, runtime) => ({
  anchor: {
    position: 'absolute',
    top: Math.max(runtime.insets.top, theme.space.lg),
    left: theme.space.lg,
    right: theme.space.lg,
    alignItems: 'center',
    zIndex: 3,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    maxWidth: 420,
    minHeight: 48,
    paddingVertical: theme.space.sm,
    paddingLeft: theme.space.md,
    paddingRight: theme.space.lg + theme.space.xs,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.rule,
    backgroundColor: theme.colors.surface,
  },
  hands: { position: 'absolute', width: MARK, height: MARK },
  text: { flexShrink: 1, marginLeft: theme.space.xs },
}));
