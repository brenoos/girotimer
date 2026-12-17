import type { ReactNode } from 'react';
import { Pressable } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Text } from './Text';
import type { PressState } from '@/ui/press';

type Kind = 'primary' | 'plain' | 'danger';

/**
 * Primary: ink pill, one per screen. Plain: text only, for secondary actions.
 * Danger: text only, in red, for what deletes.
 */
export function Button({
  label,
  kind = 'plain',
  onPress,
  icon,
}: {
  label: string;
  kind?: Kind;
  onPress: () => void;
  icon?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={(state: PressState) => styles.button(kind, state.pressed, !!state.hovered)}
    >
      {icon}
      <Text variant="bodyStrong" tone={tones[kind]}>
        {label}
      </Text>
    </Pressable>
  );
}

const tones = { primary: 'paper', plain: 'ink', danger: 'danger' } as const;

const styles = StyleSheet.create((theme) => ({
  // Hover: plain buttons get a quiet fill, so they read as buttons; the
  // primary one dims a little.
  button: (kind: Kind, pressed: boolean, hovered: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.sm,
    minHeight: 44,
    paddingHorizontal: kind === 'primary' ? theme.space.xl : theme.space.sm,
    borderRadius: theme.radius.pill,
    backgroundColor:
      kind === 'primary' ? theme.colors.ink : hovered ? theme.colors.wash : 'transparent',
    opacity: pressed ? 0.7 : hovered && kind === 'primary' ? 0.85 : 1,
  }),
}));
