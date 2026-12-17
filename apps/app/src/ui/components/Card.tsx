import type { PropsWithChildren, ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Text } from './Text';
import { highlighted, type PressState } from '@/ui/press';

type CardProperties = PropsWithChildren<{
  /** Small label at the top, sentence case. */
  title?: string;
  /** Element at the right of the title, such as a median. */
  aside?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}>;

/** A surface block for the stats grid: no border, no shadow. */
export function Card({
  title,
  aside,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  style,
  children,
}: CardProperties) {
  const content = (
    <>
      {title || aside ? (
        <View style={styles.header}>
          {title ? (
            <Text variant="caption" tone="graphite">
              {title}
            </Text>
          ) : (
            <View />
          )}
          {aside}
        </View>
      ) : null}
      {children}
    </>
  );

  if (!onPress) return <View style={[styles.card(false), style]}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={(state: PressState) => [styles.card(highlighted(state)), style]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: (pressed: boolean) => ({
    borderRadius: theme.radius.md + 4,
    padding: theme.space.lg,
    gap: theme.space.sm,
    backgroundColor: pressed ? theme.colors.wash : theme.colors.surface,
  }),
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
}));
