import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { shortcutsFor, worksTyping, type ShortcutId } from '@/core/shortcuts';
import { useFocusMode } from '@/state/focus';
import { usePreferences } from '@/state/preferences';
import { useZen } from '@/state/zen';
import { DESK_MIN_WIDTH, SHELF_MIN_WIDTH } from '@/ui/desk/widths';

import { Keycap } from './Keycap';
import { useLayer } from './layers';
import { useTyping } from '../timer/useTyping';
import { Switch } from './Switch';
import { Text } from './Text';

/** Each shortcut under the name its control has, where it has one. */
const LABELS: Record<ShortcutId, string> = {
  plusTwo: 'shortcuts.plusTwo',
  dnf: 'shortcuts.dnf',
  delete: 'shortcuts.delete',
  zen: 'zen.enter',
  shelf: 'desk.sessions',
  ledger: 'shortcuts.ledger',
};

/** The choice of having the shortcuts, and which they are. */
export function Shortcuts({ switchRef }: { switchRef?: Ref<ComponentRef<typeof View>> }) {
  const { t: translate } = useTranslation();
  const { width } = useWindowDimensions();
  const enabled = usePreferences((store) => store.keyboardShortcuts);
  const setEnabled = usePreferences((store) => store.setKeyboardShortcuts);
  const typing = useTyping();
  const list = shortcutsFor({ desk: width >= DESK_MIN_WIDTH, shelf: width >= SHELF_MIN_WIDTH });

  return (
    <View>
      <Switch
        ref={switchRef}
        label={translate('shortcuts.enable')}
        value={enabled}
        onChange={setEnabled}
      />
      <View role="list">
        {list.map(({ id, key }) => (
          <View
            key={id}
            role="listitem"
            style={styles.shortcut(!enabled || (typing && !worksTyping(id)))}
          >
            <Text variant="caption" tone="graphite" numberOfLines={1} style={styles.label}>
              {translate(LABELS[id])}
            </Text>
            <Keycap>{key}</Keycap>
          </View>
        ))}
      </View>
      {typing && enabled ? (
        <Text variant="caption" tone="graphite" style={styles.note}>
          {translate('shortcuts.whileTyping')}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The shortcuts in a small box over the control that opens it, like a hover
 * label that stays. A click outside, Escape or moving on with Tab closes it,
 * and so does anything that takes the desk's columns away.
 */
export function ShortcutsMenu({
  children,
}: {
  children: (open: boolean, toggle: () => void) => ReactNode;
}) {
  const { t: translate } = useTranslation();
  const [wanted, setWanted] = useState(false);
  const timing = useFocusMode((store) => store.active);
  const zen = useZen((store) => store.active);
  const away = timing || zen;
  // Closed for good, so it isn't open again when the columns come back.
  if (wanted && away) setWanted(false);
  const open = wanted && !away;
  useLayer(open);

  const frame = useRef<ComponentRef<typeof View>>(null);
  const toggleSwitch = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (!open) return;
    // React Native Web renders DOM elements.
    const element = frame.current as unknown as HTMLElement | null;
    const inside = (target: EventTarget | null) =>
      target instanceof Node && !!element?.contains(target);
    // Back to the control that opened it, unless the focus has moved on.
    const before = document.activeElement;
    const focus = requestAnimationFrame(() =>
      (toggleSwitch.current as unknown as HTMLElement | null)?.focus({ preventScroll: true }),
    );
    const point = (event: PointerEvent) => {
      if (!inside(event.target)) setWanted(false);
    };
    const moved = (event: FocusEvent) => {
      if (!inside(event.target)) setWanted(false);
    };
    const down = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setWanted(false);
    };
    window.addEventListener('pointerdown', point, { capture: true });
    document.addEventListener('focusin', moved);
    window.addEventListener('keydown', down, { capture: true });
    return () => {
      cancelAnimationFrame(focus);
      window.removeEventListener('pointerdown', point, { capture: true });
      document.removeEventListener('focusin', moved);
      window.removeEventListener('keydown', down, { capture: true });
      if (inside(document.activeElement) && before instanceof HTMLElement)
        before.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <View ref={frame} style={styles.frame}>
      <View
        role="dialog"
        aria-label={translate('shortcuts.title')}
        aria-hidden={!open}
        style={styles.menu(open)}
        pointerEvents={open ? 'auto' : 'none'}
      >
        <Shortcuts switchRef={toggleSwitch} />
      </View>
      {children(open, () => setWanted(!open))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  shortcut: (off: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    minHeight: 28,
    // Still legible when off: they're what would come back.
    opacity: off ? 0.4 : 1,
    _web: { transitionProperty: 'opacity', transitionDuration: '160ms' },
  }),
  label: { flex: 1 },
  note: { marginTop: theme.space.xs },
  frame: { zIndex: 1 },
  // Like a hover label: framed, no shadow, drifting in from close by.
  menu: (open: boolean) => ({
    position: 'absolute',
    right: 0,
    bottom: '100%',
    left: 0,
    marginBottom: theme.space.sm,
    paddingHorizontal: theme.space.md,
    paddingTop: theme.space.xs,
    paddingBottom: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.rule,
    backgroundColor: theme.colors.surface,
    opacity: open ? 1 : 0,
    transform: [{ translateY: open ? 0 : 6 }],
    _web: {
      // Unseen, it can't take the keyboard's focus.
      visibility: open ? 'visible' : 'hidden',
      transitionProperty: 'opacity, transform, visibility',
      // Seen at once when it opens, so it can take the focus.
      transitionDuration: open ? '160ms, 160ms, 0ms' : '120ms',
      transitionTimingFunction: 'cubic-bezier(0.2, 0, 0, 1)',
    },
  }),
}));
