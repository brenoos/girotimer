import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';
import { scheduleOnRN } from 'react-native-worklets';

import { fading } from '../fade';
import { motion } from '../tokens';
import { useModalOrientations } from '../turning';
import { useLayer } from './layers';
import { MenuHost, type MenuHostHandle } from './MenuHost';
import { Text } from './Text';

const ENTER_EASING = Easing.bezier(...motion.easeEnter);
const EXIT_EASING = Easing.bezier(...motion.easeExit);
/** This close to the end of what it holds counts as being there. */
const END_REACH = 24;

/**
 * A panel that rises from the bottom over a dimmed screen, and sinks back
 * when closed (the modal stays up until it's gone). It only fades with
 * reduced motion. Tapping outside, Escape on web or the back button on Android
 * closes it; with a menu open in it, only the menu.
 */
export function Sheet({
  visible,
  title,
  onClose,
  onClosed,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  /**
   * Once it's gone from the screen, the system's window included: only then can
   * iOS open another screen. One asked for before that waits for the next touch.
   */
  onClosed?: () => void;
  children: ReactNode;
}) {
  const { height } = useWindowDimensions();
  const orientations = useModalOrientations();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  // Until it's gone: while it leaves, it still holds the keyboard's focus.
  useLayer(mounted);
  const menus = useRef<MenuHostHandle>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  /** 0 = below the screen, 1 = in place. */
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      // Starts on the next frame: an animation started as the view mounts
      // may not run on web.
      const frame = requestAnimationFrame(() =>
        progress.set(withTiming(1, { duration: motion.enter, easing: ENTER_EASING, ...fading })),
      );
      return () => cancelAnimationFrame(frame);
    }
    progress.set(
      withTiming(0, { duration: motion.base, easing: EXIT_EASING, ...fading }, (finished) => {
        if (finished) scheduleOnRN(setMounted, false);
      }),
    );
  }, [visible, mounted, progress]);

  // What unfolds at the end of a long list would open out of sight.
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const scroll = useRef({ offset: 0, room: 0, content: 0 });
  useEffect(() => {
    if (!mounted) scroll.current = { offset: 0, room: 0, content: 0 };
  }, [mounted]);
  const followEnd = (content: number) => {
    const { offset, room, content: previous } = scroll.current;
    scroll.current.content = content;
    const atEnd = offset + room >= previous - END_REACH;
    if (previous > 0 && content > previous && atEnd) {
      scroller.current?.scrollToEnd({ animated: !reduceMotion });
    }
  };

  // iOS says itself when its window is gone (`onDismiss`).
  const shown = useRef(false);
  useEffect(() => {
    if (Platform.OS === 'ios') return;
    if (mounted) {
      shown.current = true;
    } else if (shown.current) {
      shown.current = false;
      onClosed?.();
    }
  }, [mounted, onClosed]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const panelStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: progress.get(), transform: [] }
      : { opacity: 1, transform: [{ translateY: (1 - progress.get()) * height }] },
  );

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      supportedOrientations={orientations}
      onDismiss={onClosed}
      onRequestClose={() => {
        if (!menus.current?.closeMenu()) onClose();
      }}
    >
      <View style={styles.window} pointerEvents={visible ? 'auto' : 'none'}>
        <MenuHost ref={menus} style={styles.root} ownWindow onOpenChange={setMenuOpen}>
          <Animated.View style={[styles.backdrop, backdropStyle]}>
            <Pressable
              style={styles.backdropTarget}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={title}
            />
          </Animated.View>
          <Animated.View style={[styles.panel, panelStyle]} accessibilityViewIsModal={!menuOpen}>
            <View style={styles.handle} />
            <Text variant="title" accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            <ScrollView
              ref={scroller}
              onScroll={(event) => {
                scroll.current.offset = event.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={32}
              onLayout={(event) => {
                scroll.current.room = event.nativeEvent.layout.height;
              }}
              onContentSizeChange={(_width, content) => followEnd(content)}
              bounces={false}
              showsVerticalScrollIndicator={false}
              style={styles.scroller}
              contentContainerStyle={styles.content}
            >
              {children}
            </ScrollView>
          </Animated.View>
        </MenuHost>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create((theme, runtime) => ({
  window: { flex: 1 },
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: theme.colors.scrim,
  },
  backdropTarget: { flex: 1 },
  panel: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '85%',
    alignSelf: 'center',
    paddingHorizontal: theme.space.xl,
    paddingTop: theme.space.sm,
    paddingBottom: Math.max(runtime.insets.bottom, theme.space.lg),
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    // On black paper the surface alone barely separates from the scrim.
    borderTopWidth: theme.scheme === 'dark' ? 1 : 0,
    borderColor: theme.colors.rule,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: theme.space.lg,
    backgroundColor: theme.colors.rule,
  },
  title: { marginBottom: theme.space.lg },
  // From edge to edge, so it doesn't cut what reaches past the text (a row's fill, its menu).
  scroller: { marginHorizontal: -theme.space.xl },
  content: { paddingHorizontal: theme.space.xl },
}));
