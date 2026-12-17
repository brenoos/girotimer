import { useState, type ComponentRef, type Ref } from 'react';
import { TextInput, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Text } from './Text';

const LENGTH = 6;

/**
 * Six digits on six stickers, one face of the cube each: empty ones are sunk
 * into the paper, and each digit raises its own. It's a single text input
 * (invisible, over the stickers), so pasting, autofill from the email and
 * screen readers work as in any field.
 */
export function CodeField({
  label,
  value,
  onChange,
  autoFocus,
  invalid,
  ref,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  invalid: boolean;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrapper}>
      <Text variant="bodyStrong" tone="graphite" style={styles.label}>
        {label}
      </Text>
      <View style={styles.stickers}>
        {Array.from({ length: LENGTH }, (_, index) => {
          const digit = value[index];
          const next = focused && index === Math.min(value.length, LENGTH - 1);
          return (
            <View
              key={index}
              style={styles.sticker(digit !== undefined, next, invalid)}
              aria-hidden
            >
              <Text variant="title" tone={invalid ? 'danger' : 'ink'} tabular>
                {digit ?? ''}
              </Text>
            </View>
          );
        })}
        <TextInput
          ref={ref}
          style={styles.input}
          accessibilityLabel={label}
          value={value}
          onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, LENGTH))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus={autoFocus}
          keyboardType="number-pad"
          inputMode="numeric"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          caretHidden
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrapper: { marginBottom: theme.space.lg },
  label: { marginBottom: theme.space.sm },
  // Narrow phones shrink the stickers instead of cutting the last one.
  stickers: { flexDirection: 'row', gap: theme.space.sm, width: '100%', maxWidth: 316 },
  sticker: (filled: boolean, next: boolean, invalid: boolean) => ({
    flex: 1,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: invalid
      ? theme.colors.danger
      : next
        ? theme.colors.ink
        : filled
          ? theme.colors.rule
          : 'transparent',
    backgroundColor: filled ? theme.colors.surface : theme.colors.wash,
  }),
  input: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    fontSize: 16,
    color: 'transparent',
    opacity: 0.011,
    _web: { outlineStyle: 'none', cursor: 'text', opacity: 0 },
  },
}));
