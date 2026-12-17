import { useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import { StyleSheet, withUnistyles } from 'react-native-unistyles';

import { Icon } from './Icon';

// Placeholder and cursor colors are props, not styles.
const ThemedInput = withUnistyles(TextInput, (theme) => ({
  placeholderTextColor: theme.colors.graphite,
  selectionColor: theme.colors.ink,
  cursorColor: theme.colors.ink,
}));

/** A sunken search field with a clear button once there is text. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  clearLabel,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  clearLabel: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field(focused)}>
      <Icon name="search" tone="graphite" size={18} />
      <ThemedInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        enterKeyHint="search"
        inputMode={Platform.OS === 'web' ? 'search' : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={styles.input}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          hitSlop={10}
          onPress={() => onChangeText('')}
        >
          <Icon name="close" tone="graphite" size={16} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // Focus outlines the whole field, not just the text inside it.
  field: (focused: boolean) => ({
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    height: 40,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.wash,
    borderWidth: 1.5,
    borderColor: focused ? theme.colors.graphite : 'transparent',
  }),
  input: {
    ...theme.type.body,
    flex: 1,
    height: 40,
    paddingVertical: 0,
    color: theme.colors.ink,
    // The field draws the focus ring (web).
    _web: { outlineStyle: 'none' },
  },
}));
