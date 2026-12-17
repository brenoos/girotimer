import * as Haptics from 'expo-haptics';
import { Platform, Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { Segment } from './Segmented';
import { Text } from './Text';
import { highlighted, type PressState } from '@/ui/press';

const PADDING = 3;

/**
 * The segmented control's look for more choices than fit in a row: the same
 * sunken track, wrapped into a grid, with the chosen cell raised. `disabled`
 * keeps the choice visible but fixed, with `note` saying why.
 */
export function ChoiceGrid<Value extends string>({
  title,
  choices,
  value,
  onChange,
  columns = 3,
  disabled = false,
  note,
}: {
  title: string;
  choices: Segment<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  columns?: number;
  disabled?: boolean;
  note?: string;
}) {
  return (
    <View style={styles.wrapper}>
      <Text variant="bodyStrong" tone="graphite" style={styles.title}>
        {title}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.track}>
        {choices.map((choice) => {
          const selected = choice.value === value;
          return (
            <View key={choice.value} style={styles.slot(columns)}>
              <Pressable
                accessibilityRole="radio"
                accessibilityLabel={choice.label}
                aria-checked={selected}
                disabled={disabled}
                accessibilityState={{ checked: selected, disabled }}
                onPress={() => {
                  if (selected) return;
                  if (Platform.OS !== 'web') void Haptics.selectionAsync();
                  onChange(choice.value);
                }}
                style={(state: PressState) =>
                  styles.cell(selected, !disabled && highlighted(state), disabled)
                }
              >
                <Text
                  variant={selected ? 'bodyStrong' : 'body'}
                  tone={selected ? 'ink' : 'graphite'}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {choice.label}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
      {note ? (
        <Text variant="caption" tone="graphite" style={styles.note}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrapper: { marginBottom: theme.space.xl },
  title: { marginBottom: theme.space.sm },
  track: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: PADDING,
    borderRadius: theme.radius.md + PADDING,
    backgroundColor: theme.colors.wash,
  },
  slot: (columns: number) => ({ width: `${100 / columns}%` }),
  note: { marginTop: theme.space.sm },
  // Fixed: the choice stays raised; the others recede.
  cell: (selected: boolean, pressed: boolean, disabled: boolean) => ({
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space.xs,
    borderRadius: theme.radius.md,
    backgroundColor: selected ? theme.colors.raised : 'transparent',
    opacity: disabled && !selected ? 0.4 : pressed && !selected ? 0.6 : 1,
  }),
}));
