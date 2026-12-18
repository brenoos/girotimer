import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { StyleSheet, withUnistyles } from 'react-native-unistyles';

import { useUndo } from '@/state/undo';
import { useZen } from '@/state/zen';
import { usePhoneLying, useTabletLying } from '@/ui/desk/shape';

import { barEntering, barExiting } from '../fade';
import { Text } from './Text';

const VISIBLE_MS = 5000;

const Working = withUnistyles(ActivityIndicator, (theme) => ({ color: theme.colors.paper }));

/**
 * "Solve deleted · Undo" bar above the tab dock. Hides itself after 5s. Zen
 * mode has none of these, except on a tablet lying down: there it can delete.
 * Work on many solves ("Deleting 130000 solves…") is said in it until it ends.
 */
export function UndoNotice() {
  const { t: translate } = useTranslation();
  const reduceMotion = useReducedMotion();
  const notice = useUndo((store) => store.notice);
  const dismiss = useUndo((store) => store.dismiss);
  const zen = useZen((store) => store.active);
  const tabletLying = useTabletLying();
  const onTimer = usePathname() === '/';
  const phoneLying = usePhoneLying();

  useEffect(() => {
    if (!notice || notice.working) return;
    // Notices with their own action (not Undo) ask for more, so they stay longer.
    const visibleMs = notice.actionLabel ? VISIBLE_MS * 2 : VISIBLE_MS;
    const timer = setTimeout(() => dismiss(notice.id), visibleMs);
    return () => clearTimeout(timer);
  }, [notice, dismiss]);

  if (!notice || (zen && !tabletLying && !phoneLying && !notice.actionLabel)) return null;

  return (
    <View style={styles.anchor(phoneLying && onTimer)} pointerEvents="box-none">
      <Animated.View
        key={notice.bar}
        // Work shows at once: a bar coming in is hidden until its animation
        // starts, and on web the work may hold the page before that.
        entering={notice.working ? undefined : barEntering(reduceMotion, 180)}
        exiting={barExiting(reduceMotion, 140)}
        style={styles.bar}
        accessibilityLiveRegion="polite"
      >
        {notice.working ? <Working size="small" /> : null}
        <Text variant="body" tone="paper" style={styles.message} numberOfLines={1}>
          {notice.message}
        </Text>
        {notice.working ? null : (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              notice.undo();
              dismiss(notice.id);
            }}
          >
            <Text variant="bodyStrong" tone="paper">
              {notice.actionLabel ?? translate('common.undo')}
            </Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create((theme, runtime) => ({
  // Over the dock; without one, where the buttons of the solve just deleted were.
  anchor: (dockless: boolean) => ({
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: Math.max(runtime.insets.bottom, theme.space.lg) + (dockless ? 0 : 72),
    alignItems: 'center',
  }),
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.lg,
    maxWidth: 420,
    marginHorizontal: theme.space.xl,
    paddingVertical: theme.space.md,
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.ink,
  },
  message: { flexShrink: 1 },
}));
