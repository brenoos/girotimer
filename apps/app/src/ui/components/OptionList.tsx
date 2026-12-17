import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Icon } from './Icon';
import { Text } from './Text';
import { Warning } from './Warning';
import { highlighted, type PressState } from '@/ui/press';

export type Option = {
  key: string;
  label: string;
  detail?: string;
  leading?: ReactNode;
  selected?: boolean;
  /** Deletes something: the label says so in red. */
  destructive?: boolean;
  /** What choosing it deletes, in red under the label. */
  warning?: string;
  onPress: () => void;
};

/**
 * A list of choices divided by hairlines. No card behind it: the rules and
 * the check mark carry the structure. With `role="button"` the rows are
 * actions instead of choices.
 */
export function OptionList({
  title,
  options,
  role = 'radio',
}: {
  title?: string;
  options: Option[];
  role?: 'radio' | 'button';
}) {
  return (
    <View style={styles.list}>
      {title ? (
        <Text variant="bodyStrong" tone="graphite" style={styles.title}>
          {title}
        </Text>
      ) : null}
      <View accessibilityRole={role === 'radio' ? 'radiogroup' : undefined}>
        {options.map((option, index) => (
          <Pressable
            key={option.key}
            accessibilityRole={role}
            accessibilityLabel={[option.label, option.detail, option.warning]
              .filter(Boolean)
              .join(', ')}
            aria-checked={role === 'radio' ? !!option.selected : undefined}
            onPress={option.onPress}
            style={(state: PressState) => styles.row(index === 0, highlighted(state))}
          >
            {option.leading}
            <View style={styles.labels}>
              <Text variant="body" tone={option.destructive ? 'danger' : 'ink'}>
                {option.label}
              </Text>
              {option.detail ? (
                <Text variant="caption" tone="graphite">
                  {option.detail}
                </Text>
              ) : null}
              {option.warning ? <Warning>{option.warning}</Warning> : null}
            </View>
            {option.selected ? <Icon name="check" size={20} active /> : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { marginBottom: theme.space.xxl },
  title: { marginBottom: theme.space.xs },
  row: (first: boolean, pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    paddingVertical: theme.space.md,
    borderTopWidth: first ? 0 : 1,
    borderTopColor: theme.colors.rule,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  labels: { flex: 1 },
}));
