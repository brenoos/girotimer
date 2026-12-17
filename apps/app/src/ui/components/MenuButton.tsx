import { useEffect, useRef, useState, type ComponentRef } from 'react';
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
import { Icon, type IconName } from './Icon';
import { useLayer } from './layers';
import { useMenuHost } from './MenuHost';
import { Text } from './Text';

export type MenuAction = {
  key: string;
  label: string;
  /** Loses something: in red, with the trash can. */
  destructive?: boolean;
  onPress: () => void;
};

const MENU_WIDTH = 240;
const ACTION_HEIGHT = 48;
/** The list's own padding and border, top and bottom. */
const MENU_EDGES = 10;
/** How far it sits from what opens it, and from the edges of the screen. */
const GAP = space.xs;
const MARGIN = space.sm;
const DRIFT = 4;

/**
 * A quiet icon at the end of a row that opens a few actions under it (above,
 * when there is no room), drawn in the `MenuHost` of the screen or the sheet.
 * Choosing the action is the confirmation: what it does is written out in the
 * menu.
 *
 * `bare` is for a row that lights up as a whole: the icon has no fill of its
 * own, and says through `onActiveChange` when it's hovered, pressed or open,
 * so the row can light up for it too.
 */
export function MenuButton({
  label,
  icon,
  actions,
  bare = false,
  onActiveChange,
}: {
  /** Says what the menu is for, read aloud and on the button. */
  label: string;
  icon: IconName;
  actions: readonly MenuAction[];
  bare?: boolean;
  onActiveChange?: (active: boolean) => void;
}) {
  const button = useRef<ComponentRef<typeof View>>(null);
  const host = useMenuHost();
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  useLayer(open);

  const active = open || hovered || pressed;
  useEffect(() => onActiveChange?.(active), [active, onActiveChange]);

  // A row that goes away with its menu open takes the menu with it.
  const shown = useRef(false);
  useEffect(
    () => () => {
      if (shown.current) host.show(null);
    },
    [host],
  );

  const close = () => {
    shown.current = false;
    setOpen(false);
    host.show(null);
    // On a computer the keyboard goes on from where it was.
    if (Platform.OS === 'web') requestAnimationFrame(() => button.current?.focus());
  };

  const choose = (action: MenuAction) => {
    close();
    action.onPress();
  };

  const show = () => {
    if (!button.current) return;
    host.measure(button.current, (frame, screen) => {
      const menuHeight = actions.length * ACTION_HEIGHT + MENU_EDGES;
      const below = frame.y + frame.height + GAP;
      const fits = below + menuHeight + MARGIN <= screen.height;
      const left = frame.x + frame.width - MENU_WIDTH;
      shown.current = true;
      setOpen(true);
      host.show(
        <Menu
          label={label}
          actions={actions}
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

  return (
    <Pressable
      ref={button}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open }}
      hitSlop={space.xs}
      onPress={show}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={(state: PressState) =>
        bare ? styles.bare(state.pressed) : styles.button(open || highlighted(state))
      }
    >
      <Icon name={icon} tone="graphite" size={20} />
    </Pressable>
  );
}

function Menu({
  label,
  actions,
  place,
  onChoose,
  onClose,
  ownWindow,
}: {
  label: string;
  actions: readonly MenuAction[];
  place: { top: number; left: number };
  onChoose: (action: MenuAction) => void;
  onClose: () => void;
  /** The window closes it with Escape (see `MenuHost`). */
  ownWindow: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const items = useRef<(ComponentRef<typeof View> | null)[]>([]);

  // Animated on the next frame: an animation that starts as the view mounts
  // may not run on web.
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      progress.set(withTiming(1, { duration: motion.quick, ...fading })),
    );
    return () => cancelAnimationFrame(frame);
  }, [progress]);

  // On a computer it's a list: it opens on the first action, and the arrows move.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let position = 0;
    const focus = (next: number) => {
      position = (next + actions.length) % actions.length;
      items.current[position]?.focus();
    };
    const frame = requestAnimationFrame(() => focus(0));
    const down = (event: KeyboardEvent) => {
      if (event.key === 'ArrowDown') focus(position + 1);
      else if (event.key === 'ArrowUp') focus(position - 1);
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
        accessibilityRole="menu"
        aria-label={label}
        accessibilityViewIsModal
      >
        {actions.map((action, index) => (
          <Pressable
            key={action.key}
            ref={(item) => {
              items.current[index] = item;
            }}
            accessibilityRole="menuitem"
            accessibilityLabel={action.label}
            onPress={() => onChoose(action)}
            style={(state: PressState) => styles.action(highlighted(state))}
          >
            {action.destructive ? <Icon name="trash" tone="danger" size={20} /> : null}
            <Text
              variant="bodyStrong"
              tone={action.destructive ? 'danger' : 'ink'}
              numberOfLines={1}
              style={styles.actionLabel}
            >
              {action.label}
            </Text>
          </Pressable>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // Pulled out by its own padding, so the icon ends where everything does.
  button: (active: boolean) => ({
    width: 44,
    height: 44,
    marginRight: -theme.space.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: active ? theme.colors.wash : 'transparent',
  }),
  // No fill: the row around it lights up. A little in from the row's end.
  bare: (pressed: boolean) => ({
    width: 44,
    height: 44,
    marginRight: -theme.space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: pressed ? 0.6 : 1,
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
  action: (active: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    height: ACTION_HEIGHT,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: active ? theme.colors.wash : 'transparent',
    _web: { outlineOffset: -2 },
  }),
  actionLabel: { flexShrink: 1 },
}));
