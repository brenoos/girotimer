import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import { motion } from '../tokens';
import { Text } from './Text';

export type Segment<Value extends string> = { value: Value; label: string };

type SegmentedProperties<Value extends string> = {
  /** Visible label above the control, also used as its accessible name. */
  title: string;
  /** Keep the title for screen readers only (the control explains itself). */
  hideTitle?: boolean;
  segments: Segment<Value>[];
  value: Value;
  onChange: (value: Value) => void;
};

const PADDING = 3;

/**
 * Segmented control: a sunken track with a raised thumb that slides to the
 * chosen segment.
 */
export function Segmented<Value extends string>({
  title,
  hideTitle = false,
  segments,
  value,
  onChange,
}: SegmentedProperties<Value>) {
  const [width, setWidth] = useState(0);
  const index = Math.max(
    0,
    segments.findIndex((segment) => segment.value === value),
  );
  const segmentWidth = width > 0 ? (width - PADDING * 2) / segments.length : 0;

  // The thumb jumps to its first place and slides only on later changes: an
  // animation started as it mounts doesn't always run on web.
  const offset = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (segmentWidth === 0) return;
    const target = index * segmentWidth;
    offset.set(placed.current ? withTiming(target, { duration: motion.base }) : target);
    placed.current = true;
  }, [index, segmentWidth, offset]);

  const thumbStyle = useAnimatedStyle(() => ({
    width: segmentWidth,
    transform: [{ translateX: offset.get() }],
  }));

  return (
    <View style={styles.wrapper}>
      {hideTitle ? null : (
        <Text variant="bodyStrong" tone="graphite" style={styles.title}>
          {title}
        </Text>
      )}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={title}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={styles.track}
      >
        {segmentWidth > 0 ? <Animated.View style={[styles.thumb, thumbStyle]} /> : null}
        {segments.map((segment) => {
          const selected = segment.value === value;
          return (
            <Pressable
              key={segment.value}
              accessibilityRole="radio"
              accessibilityLabel={segment.label}
              aria-checked={selected}
              onPress={() => {
                if (selected) return;
                if (Platform.OS !== 'web') void Haptics.selectionAsync();
                onChange(segment.value);
              }}
              style={styles.segment}
            >
              <Text
                variant={selected ? 'bodyStrong' : 'body'}
                tone={selected ? 'ink' : 'graphite'}
                numberOfLines={1}
              >
                {segment.label}
              </Text>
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
  track: {
    flexDirection: 'row',
    padding: PADDING,
    borderRadius: theme.radius.md + PADDING,
    backgroundColor: theme.colors.wash,
  },
  thumb: {
    position: 'absolute',
    top: PADDING,
    bottom: PADDING,
    left: PADDING,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.raised,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    paddingHorizontal: theme.space.xs,
  },
}));
