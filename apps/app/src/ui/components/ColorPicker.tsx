import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { stickerColors, type StickerColor } from '../tokens';
import { Text } from './Text';

/** The six sticker colors as swatches; the chosen one gets a ring. */
export function ColorPicker({
  title,
  value,
  labels,
  onChange,
}: {
  title: string;
  value: StickerColor;
  labels: Record<StickerColor, string>;
  onChange: (color: StickerColor) => void;
}) {
  return (
    <View style={styles.wrapper}>
      <Text variant="bodyStrong" tone="graphite" style={styles.title}>
        {title}
      </Text>
      <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={title}>
        {stickerColors.map((color) => {
          const selected = color === value;
          return (
            <Pressable
              key={color}
              accessibilityRole="radio"
              accessibilityLabel={labels[color]}
              aria-checked={selected}
              onPress={() => onChange(color)}
              style={styles.ring(selected)}
            >
              <View style={styles.swatch(color)} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrapper: { marginBottom: theme.space.xl },
  title: { marginBottom: theme.space.sm },
  row: { flexDirection: 'row', gap: theme.space.sm, flexWrap: 'wrap' },
  ring: (selected: boolean) => ({
    padding: 3,
    borderRadius: theme.radius.md + 3,
    borderWidth: 2,
    borderColor: selected ? theme.colors.ink : 'transparent',
  }),
  swatch: (color: StickerColor) => ({
    width: 36,
    height: 36,
    borderRadius: theme.radius.md - 2,
    backgroundColor: theme.stickers[color].fill,
    borderWidth: theme.stickers[color].outlined ? 1 : 0,
    borderColor: theme.colors.graphite,
  }),
}));
