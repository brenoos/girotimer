import { useIsFocused, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';
import { scheduleOnRN } from 'react-native-worklets';

import { useDeskShape } from '@/ui/desk/shape';
import { fading } from '@/ui/fade';
import { motion } from '@/ui/tokens';

import { hasLayer } from './layers';
import {
  OverlayEnteredContext,
  OverlayLeaveContext,
  OverlayPlaceContext,
  type OverlayLeave,
} from './overlayLeave';

/** Opening follows the desk's fold (`motion.enter`); closing is quicker (`motion.base`), it answers a dismissal. */
const ENTER_EASING = Easing.bezier(...motion.easeEnter);
const EXIT_EASING = Easing.bezier(...motion.easeExit);
/** The side panel: one more column laid over the desk, as wide as the ledger plus a margin. */
const PANEL_WIDTH = 440;

/**
 * Frame for modal routes (Settings, Bluetooth, Session, Solve), which the
 * stack presents as transparent modals over the page: always on the web, on a
 * tablet lying down. On a desk lying down the route arrives as a column
 * sliding in from the right edge; otherwise it rises from the bottom as a
 * sheet. Either way the page stays dimmed behind, and pressing it (or Escape)
 * closes the route.
 *
 * Closing goes through `useOverlayLeave()`: the panel slides back out, then
 * the route navigates away. (The browser's back button removes it at once.)
 */
export function OverlayFrame({ title, children }: { title?: string; children: ReactNode }) {
  const navigation = useNavigation();
  const focused = useIsFocused();
  const { height } = useWindowDimensions();
  // It follows the window: turned upright, a side column becomes a sheet.
  const side = useDeskShape() === 'wide';
  const [leaving, setLeaving] = useState(false);
  const [entered, setEntered] = useState(false);
  /** What to do once the exit is over. */
  const after = useRef<(() => void) | null>(null);
  const panel = useRef<HTMLElement | null>(null);
  const reduceMotion = useReducedMotion();
  /** 0 = off screen, 1 = in place. */
  const progress = useSharedValue(0);

  // The first frame draws the panel off screen; the entrance starts on the
  // next one (an animation started as the view mounts may not run on web).
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      progress.set(
        withTiming(1, { duration: motion.enter, easing: ENTER_EASING, ...fading }, (finished) => {
          if (finished) scheduleOnRN(setEntered, true);
        }),
      ),
    );
    return () => cancelAnimationFrame(frame);
  }, [progress]);

  const finish = useCallback(() => after.current?.(), []);
  const leave = useCallback<OverlayLeave>(
    (then) => {
      if (after.current) return;
      after.current = then;
      setLeaving(true);
      progress.set(
        withTiming(0, { duration: motion.base, easing: EXIT_EASING, ...fading }, (finished) => {
          if (finished) scheduleOnRN(finish);
        }),
      );
    },
    [progress, finish],
  );
  const back = useCallback(() => leave(() => navigation.goBack()), [leave, navigation]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  // A little past the panel's own size, so nothing of its edge is left showing.
  // With reduced motion it only fades, in place.
  const panelStyle = useAnimatedStyle(() => {
    const away = reduceMotion ? 0 : 1 - progress.get();
    return {
      opacity: reduceMotion ? progress.get() : 1,
      transform: side
        ? [{ translateX: away * (PANEL_WIDTH + 24) }]
        : [{ translateY: away * (height + 24) }],
    };
  });

  // Keyboard users land inside the panel, not on the page under it.
  useEffect(() => {
    if (Platform.OS === 'web') panel.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!focused || Platform.OS !== 'web') return;
    const down = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || hasLayer()) return;
      event.preventDefault();
      back();
    };
    // Captured: React Native Web's text fields stop keys from bubbling, so
    // with a field focused Escape would never get here.
    window.addEventListener('keydown', down, { capture: true });
    return () => window.removeEventListener('keydown', down, { capture: true });
  }, [focused, back]);

  return (
    <View style={styles.root} pointerEvents={leaving ? 'none' : 'auto'}>
      <Animated.View style={[styles.scrimLayer, scrimStyle]}>
        <Pressable
          style={styles.scrim}
          onPress={back}
          accessibilityElementsHidden
          importantForAccessibility="no"
          tabIndex={-1}
        />
      </Animated.View>
      <Animated.View
        ref={(node: object | null) => {
          // React Native Web renders a DOM element.
          panel.current = node as unknown as HTMLElement | null;
        }}
        style={[side ? styles.side : styles.sheet, panelStyle]}
        role="dialog"
        aria-modal
        aria-label={title}
        tabIndex={-1}
      >
        {side ? null : <View style={styles.handle} />}
        <View style={styles.body}>
          <OverlayLeaveContext value={leave}>
            <OverlayEnteredContext value={entered}>
              <OverlayPlaceContext value={side ? 'side' : 'sheet'}>{children}</OverlayPlaceContext>
            </OverlayEnteredContext>
          </OverlayLeaveContext>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1 },
  scrimLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  scrim: { flex: 1, backgroundColor: theme.colors.scrim, _web: { cursor: 'default' } },
  // No shadow: like the desk's columns, a hairline and a step in paper.
  side: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: PANEL_WIDTH,
    maxWidth: '100%',
    backgroundColor: theme.colors.paper,
    borderLeftWidth: 1,
    borderLeftColor: theme.colors.rule,
    _web: { outlineStyle: 'none' },
  },
  sheet: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    left: 0,
    height: '92%',
    overflow: 'hidden',
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    backgroundColor: theme.colors.paper,
    borderTopWidth: theme.scheme === 'dark' ? 1 : 0,
    borderColor: theme.colors.rule,
    _web: { outlineStyle: 'none' },
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginTop: theme.space.sm,
    backgroundColor: theme.colors.rule,
  },
  body: { flex: 1 },
}));
