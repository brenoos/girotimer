import { useEffect, useRef, useState, type ComponentRef } from 'react';
import * as Haptics from 'expo-haptics';
import { BackHandler, Platform, Pressable, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import { highlighted, type PressState } from '@/ui/press';

import { fading } from '../fade';
import { motion, space } from '../tokens';
import { Icon } from './Icon';
import { useLayer } from './layers';
import { useMenuHost } from './MenuHost';
import { Text } from './Text';

type Choice<Value extends string> = { value: Value; label: string };

const MENU_WIDTH = 220;
const OPTION_HEIGHT = 48;
/** The list's own padding and border, top and bottom. */
const MENU_EDGES = 10;
/** How far it sits from what opens it, and from the edges of the screen. */
const GAP = space.xs;
const MARGIN = space.sm;
const DRIFT = 4;

/**
 * One choice out of a few that don't need to be all on screen: a row with the
 * name on the left and the choice on the right, which opens a list under it
 * (above, when there is no room). With `hideTitle`, the choice alone, quiet, at
 * the start of a line that has something else at its end; the name is only
 * spoken.
 */
export function Select<Value extends string>({
  title,
  choices,
  value,
  onChange,
  hideTitle = false,
}: {
  title: string;
  choices: readonly Choice<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  hideTitle?: boolean;
}) {
  const button = useRef<ComponentRef<typeof View>>(null);
  const host = useMenuHost();
  const [open, setOpen] = useState(false);
  useLayer(open);

  const close = () => {
    setOpen(false);
    host.show(null);
    // On a computer the keyboard goes on from where it was.
    if (Platform.OS === 'web') requestAnimationFrame(() => button.current?.focus());
  };

  const show = () => {
    if (!button.current) return;
    host.measure(button.current, (frame, screen) => {
      const menuHeight = choices.length * OPTION_HEIGHT + MENU_EDGES;
      const below = frame.y + frame.height + GAP;
      const fits = below + menuHeight + MARGIN <= screen.height;
      // Under the choice, from the edge it keeps to.
      const left = hideTitle ? frame.x : frame.x + frame.width - MENU_WIDTH;
      setOpen(true);
      host.show(
        <Menu
          title={title}
          choices={choices}
          value={value}
          place={{
            top: Math.max(MARGIN, fits ? below : frame.y - GAP - menuHeight),
            left: Math.min(Math.max(MARGIN, left), screen.width - MENU_WIDTH - MARGIN),
          }}
          onChoose={choose}
          onClose={close}
          ownWindow={host.ownWindow}
        />,
        close,
      );
    });
  };

  const choose = (next: Value) => {
    close();
    if (next === value) return;
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    onChange(next);
  };

  const current = choices.find((choice) => choice.value === value);
  const trigger = (
    <Pressable
      ref={button}
      accessibilityRole="combobox"
      accessibilityLabel={`${title}, ${current?.label ?? ''}`}
      accessibilityState={{ expanded: open }}
      onPress={show}
      style={(state: PressState) => styles.button(open || highlighted(state), hideTitle)}
    >
      <Text variant="body" tone={hideTitle ? 'graphite' : 'ink'} numberOfLines={1}>
        {current?.label}
      </Text>
      <Icon name="choose" tone="graphite" size={16} active />
    </Pressable>
  );
  if (hideTitle) return trigger;
  return (
    <View style={styles.row}>
      <Text variant="bodyStrong" tone="graphite" style={styles.title}>
        {title}
      </Text>
      {trigger}
    </View>
  );
}

function Menu<Value extends string>({
  title,
  choices,
  value,
  place,
  onChoose,
  onClose,
  ownWindow,
}: {
  title: string;
  choices: readonly Choice<Value>[];
  value: Value;
  place: { top: number; left: number };
  onChoose: (value: Value) => void;
  onClose: () => void;
  /** The window closes it with Escape (see `MenuHost`). */
  ownWindow: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const options = useRef<(ComponentRef<typeof View> | null)[]>([]);
  const start = Math.max(
    0,
    choices.findIndex((choice) => choice.value === value),
  );

  // Animated on the next frame: an animation that starts as the view mounts
  // may not run on web.
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      progress.set(withTiming(1, { duration: motion.quick, ...fading })),
    );
    return () => cancelAnimationFrame(frame);
  }, [progress]);

  // On a computer it's a list: it opens on the choice, and the arrows move.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let position = start;
    const focus = (next: number) => {
      position = (next + choices.length) % choices.length;
      options.current[position]?.focus();
    };
    const frame = requestAnimationFrame(() => focus(start));
    const down = (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown') focus(position + 1);
      else if (event.key === 'ArrowUp') focus(position - 1);
      else if (event.key === 'Home') focus(0);
      else if (event.key === 'End') focus(choices.length - 1);
      else if (event.key === 'Tab') onClose();
      else if (event.key === 'Escape') {
        if (!ownWindow) onClose();
      } else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', down, { capture: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', down, { capture: true });
    };
    // Set up once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
    // Set up once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const menuStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: reduceMotion ? [] : [{ translateY: (progress.get() - 1) * DRIFT }],
  }));

  return (
    <View style={styles.layer}>
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        tabIndex={-1}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <Animated.View
        style={[styles.menu(place.top, place.left), menuStyle]}
        accessibilityRole="radiogroup"
        aria-label={title}
        accessibilityViewIsModal
      >
        {choices.map((choice, index) => {
          const selected = choice.value === value;
          return (
            <Pressable
              key={choice.value}
              ref={(option) => {
                options.current[index] = option;
              }}
              accessibilityRole="radio"
              aria-checked={selected}
              accessibilityLabel={choice.label}
              onPress={() => onChoose(choice.value)}
              style={(state: PressState) => styles.option(highlighted(state))}
            >
              <Text variant={selected ? 'bodyStrong' : 'body'} numberOfLines={1}>
                {choice.label}
              </Text>
              {selected ? <Icon name="check" size={20} active /> : null}
            </Pressable>
          );
        })}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    marginBottom: theme.space.xl,
  },
  title: { flexShrink: 1 },
  // Pulled out by its own padding, so the choice ends (or, alone, begins) where
  // everything does.
  button: (active: boolean, leading: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: theme.space.sm,
    minHeight: 44,
    marginRight: leading ? 0 : -theme.space.md,
    marginLeft: leading ? -theme.space.md : 0,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: active ? theme.colors.wash : 'transparent',
  }),
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 1 },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    _web: { cursor: 'default' },
  },
  menu: (top: number, left: number) => ({
    position: 'absolute',
    top,
    left,
    width: MENU_WIDTH,
    padding: MENU_EDGES / 2 - 1,
    borderRadius: theme.radius.md + MENU_EDGES / 2 - 1,
    borderWidth: 1,
    borderColor: theme.colors.rule,
    backgroundColor: theme.colors.surface,
  }),
  option: (active: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: OPTION_HEIGHT,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: active ? theme.colors.wash : 'transparent',
    _web: { outlineOffset: -2 },
  }),
}));
