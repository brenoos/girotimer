import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { highlighted, type PressState } from '@/ui/press';

import { Icon } from './Icon';
import { Text } from './Text';

/** A yes or no that isn't a setting: a square, like a sticker, filled when on. */
export function Checkbox({
  label,
  detail,
  checked,
  onChange,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={detail ? `${label}. ${detail}` : label}
      aria-checked={checked}
      onPress={() => onChange(!checked)}
      style={styles.row}
    >
      {(state: PressState) => (
        <>
          <View style={styles.box(checked, highlighted(state))}>
            {checked ? <Icon name="check" tone="paper" size={16} active /> : null}
          </View>
          <View style={styles.labels}>
            <Text variant="body">{label}</Text>
            {detail ? (
              <Text variant="caption" tone="graphite">
                {detail}
              </Text>
            ) : null}
          </View>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: 'row', gap: theme.space.md, marginBottom: theme.space.xl },
  box: (checked: boolean, highlighted: boolean) => ({
    width: 22,
    height: 22,
    marginTop: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.sm,
    borderWidth: 1.5,
    borderColor: checked || highlighted ? theme.colors.ink : theme.colors.graphite,
    backgroundColor: checked ? theme.colors.ink : 'transparent',
  }),
  labels: { flex: 1 },
}));
