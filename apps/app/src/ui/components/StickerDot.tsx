import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { StickerColor } from '../tokens';

/**
 * A small square sticker: the session's color mark. Without `color` it shows
 * the active session's accent.
 */
export function StickerDot({ color, size = 10 }: { color?: StickerColor; size?: number }) {
  return <View aria-hidden style={styles.dot(size, color)} />;
}

const styles = StyleSheet.create((theme) => ({
  dot: (size: number, color?: StickerColor) => {
    const sticker = color ? theme.stickers[color] : theme.accent;
    return {
      width: size,
      height: size,
      borderRadius: size * 0.28,
      backgroundColor: sticker.fill,
      borderWidth: sticker.outlined ? 1 : 0,
      borderColor: theme.colors.graphite,
    };
  },
}));
