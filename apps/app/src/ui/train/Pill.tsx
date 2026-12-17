import { Pressable } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { highlighted, type PressState } from '@/ui/press';

import { Icon } from '../components/Icon';
import { KeyHint } from '../components/KeyHint';
import { Text } from '../components/Text';

/**
 * A round button: `primary` in ink, `wide` the same across the page, `quiet` and
 * `small` in the wash. `danger` is a small one with the trash.
 */
export function Pill({
  label,
  kind,
  disabled = false,
  onPress,
}: {
  label: string;
  kind: 'primary' | 'wide' | 'quiet' | 'small' | 'danger';
  disabled?: boolean;
  onPress: () => void;
}) {
  const inked = kind === 'primary' || kind === 'wide';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      hitSlop={kind === 'small' || kind === 'danger' ? 6 : 0}
      style={(state: PressState) => styles.pill(kind, inked, highlighted(state), disabled)}
    >
      {(state: PressState) =>
        kind === 'danger' ? (
          <>
            <Icon name="trash" tone="danger" size={18} />
            <KeyHint keys={['⌫']} shown={!!state.hovered} />
          </>
        ) : (
          <Text
            variant={kind === 'small' ? 'body' : 'bodyStrong'}
            tone={inked ? 'paper' : kind === 'small' ? 'graphite' : 'ink'}
            numberOfLines={1}
          >
            {label}
          </Text>
        )
      }
    </Pressable>
  );
}

type Kind = Parameters<typeof Pill>[0]['kind'];

const styles = StyleSheet.create((theme) => ({
  pill: (kind: Kind, inked: boolean, pressed: boolean, disabled: boolean) => ({
    minHeight: kind === 'wide' ? 52 : kind === 'primary' || kind === 'quiet' ? 44 : 36,
    minWidth: theme.size.pillMinimumWidth,
    paddingHorizontal: kind === 'primary' ? 20 : kind === 'quiet' ? theme.space.xl : theme.space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: inked ? theme.colors.ink : pressed ? theme.colors.raised : theme.colors.wash,
    opacity: disabled ? 0.35 : inked && pressed ? 0.85 : 1,
  }),
}));
