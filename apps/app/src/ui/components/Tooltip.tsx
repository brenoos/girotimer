import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import { motion } from '../tokens';
import { Text } from './Text';

export type TooltipPlacement =
  'above' | 'aboveStart' | 'aboveEnd' | 'below' | 'belowEnd' | 'left' | 'right';

/** How far the label sits from what it describes. */
const GAP = 8;
/** As wide as a label gets (as on web, `Tooltip.web`). */
const LABEL_ROOM = 216;

/**
 * The hover label of the web (Tooltip.web.tsx), in the same look, for the few
 * places a phone shows one: a dock tab held down names itself. It fades in and
 * leaves at once; keys are a computer's, so they don't show here.
 */
export function Tooltip({
  label,
  shown,
  placement,
}: {
  label: string;
  keys?: readonly string[];
  shown: boolean;
  placement: TooltipPlacement;
}) {
  if (!shown) return null;
  return (
    <View
      style={styles.anchor(placement)}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View entering={FadeIn.duration(motion.quick)} style={styles.label}>
        <Text variant="caption" tone="graphite" numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  anchor: (placement: TooltipPlacement) => {
    switch (placement) {
      case 'above':
        return {
          position: 'absolute',
          bottom: '100%',
          left: -96,
          right: -96,
          alignItems: 'center',
          paddingBottom: GAP,
        };
      // Over a control at an edge (the dock's first and last tabs): the label
      // starts or ends with it, so it never reaches past the screen.
      case 'aboveStart':
        return {
          position: 'absolute',
          bottom: '100%',
          left: 0,
          // Room for the label: without a width it would get only the tab's.
          width: LABEL_ROOM,
          alignItems: 'flex-start',
          paddingBottom: GAP,
        };
      case 'aboveEnd':
        return {
          position: 'absolute',
          bottom: '100%',
          right: 0,
          width: LABEL_ROOM,
          alignItems: 'flex-end',
          paddingBottom: GAP,
        };
      case 'below':
        return {
          position: 'absolute',
          top: '100%',
          left: -96,
          right: -96,
          alignItems: 'center',
          paddingTop: GAP,
        };
      case 'belowEnd':
        return {
          position: 'absolute',
          top: '100%',
          right: 0,
          alignItems: 'flex-end',
          paddingTop: GAP,
        };
      case 'left':
        return {
          position: 'absolute',
          right: '100%',
          top: 0,
          bottom: 0,
          justifyContent: 'center',
          paddingRight: GAP,
        };
      case 'right':
        return {
          position: 'absolute',
          left: '100%',
          top: 0,
          bottom: 0,
          justifyContent: 'center',
          paddingLeft: GAP,
        };
    }
  },
  label: {
    paddingVertical: theme.space.xs,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.rule,
  },
}));
