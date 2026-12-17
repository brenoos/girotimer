import * as Haptics from 'expo-haptics';
import { useEffect, type ComponentRef, type Ref } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import { fading } from '../fade';
import { motion } from '../tokens';
import { Text } from './Text';

const WIDTH = 40;
const HEIGHT = 24;
const PADDING = 2;
const KNOB = HEIGHT - PADDING * 2;
const TRAVEL = WIDTH - HEIGHT;
const EASING = Easing.bezier(0.3, 0, 0.1, 1);

/**
 * Something that is on or off, with its name: the knob slides across and the
 * track takes the session's color. The whole line answers.
 */
export function Switch({
  label,
  value,
  onChange,
  ref,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  ref?: Ref<ComponentRef<typeof View>>;
}) {
  // The first place is set directly; only changes animate.
  const position = useSharedValue(value ? 1 : 0);
  const color = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    position.set(withTiming(value ? 1 : 0, { duration: motion.base, easing: EASING }));
    color.set(withTiming(value ? 1 : 0, { duration: motion.base, ...fading }));
  }, [value, position, color]);

  const knobStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: position.get() * TRAVEL }],
  }));
  const colorStyle = useAnimatedStyle(() => ({ opacity: color.get() }));

  const toggle = () => {
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    onChange(!value);
  };

  return (
    <Pressable
      ref={ref}
      accessibilityRole="switch"
      accessibilityLabel={label}
      aria-checked={value}
      onPress={toggle}
      // React Native Web presses a switch with Enter, but not with Space.
      onKeyDown={
        Platform.OS === 'web'
          ? (event) => {
              if (event.nativeEvent.key !== ' ') return;
              event.preventDefault();
              toggle();
            }
          : undefined
      }
      style={styles.line}
    >
      <Text variant="body" style={styles.label}>
        {label}
      </Text>
      <View style={styles.track}>
        <Animated.View style={[styles.color, colorStyle]} />
        <Animated.View style={[styles.knob, knobStyle]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    minHeight: 44,
  },
  label: { flex: 1 },
  track: {
    width: WIDTH,
    height: HEIGHT,
    padding: PADDING,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.markQuiet,
    overflow: 'hidden',
  },
  color: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    // On is always blue, whatever the session's color.
    backgroundColor: theme.stickers.blue.track,
  },
  knob: {
    width: KNOB,
    height: KNOB,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.knob,
  },
}));
