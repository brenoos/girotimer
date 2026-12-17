import type { ComponentRef, Ref } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { StyleSheet, withUnistyles } from 'react-native-unistyles';

import { Text } from './Text';

// Placeholder and cursor colors are props, not styles.
const ThemedInput = withUnistyles(TextInput, (theme) => ({
  placeholderTextColor: theme.colors.graphite,
  selectionColor: theme.colors.ink,
  cursorColor: theme.colors.ink,
}));

/** Labeled single-line input: a quiet surface with no border. */
export function TextField({
  label,
  ref,
  ...inputProperties
}: TextInputProps & { label: string; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  return (
    <View style={styles.wrapper}>
      <Text variant="bodyStrong" tone="graphite" style={styles.label}>
        {label}
      </Text>
      <ThemedInput ref={ref} accessibilityLabel={label} {...inputProperties} style={styles.input} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrapper: { marginBottom: theme.space.xl },
  label: { marginBottom: theme.space.sm },
  input: {
    ...theme.type.body,
    color: theme.colors.ink,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.md,
    minHeight: 48,
    // The browser's ring would take the system's accent color.
    _web: { outlineColor: theme.colors.ink },
  },
}));
