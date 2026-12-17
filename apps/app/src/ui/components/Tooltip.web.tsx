import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { usePreferences } from '@/state/preferences';

import { Keycap } from './Keycap';
import { Text } from './Text';
import type { TooltipPlacement } from './Tooltip';

/** How far the label sits from what it describes. */
const GAP = 8;
/** The label drifts in from this far toward what it describes. */
const DRIFT = 6;

/**
 * A hover label: a short text and, optionally, its keys, in a small framed
 * label next to the control (positioned against the control, which every
 * React Native view is relative to). It drifts in after a beat, so passing
 * over doesn't flash it, and leaves at once. One look for every hover label
 * in the app (without the keys when the shortcuts are off): the desk grips, the "+" for a new session, the shortcut hints.
 */
export function Tooltip({
  label,
  keys: named = [],
  shown,
  placement,
}: {
  label: string;
  keys?: readonly string[];
  shown: boolean;
  placement: TooltipPlacement;
}) {
  const turnedOn = usePreferences((store) => store.keyboardShortcuts);
  const keys = turnedOn ? named : [];
  return (
    <View style={styles.anchor(placement)} pointerEvents="none" aria-hidden>
      <View style={styles.label(placement, shown, keys.length > 0)}>
        <Text variant="caption" tone="graphite" numberOfLines={1}>
          {label}
        </Text>
        {keys.map((key) => (
          <Keycap key={key}>{key}</Keycap>
        ))}
      </View>
    </View>
  );
}

function drift(placement: TooltipPlacement) {
  if (placement === 'above' || placement === 'aboveStart' || placement === 'aboveEnd') {
    return { translateY: DRIFT };
  }
  if (placement === 'left') return { translateX: DRIFT };
  if (placement === 'right') return { translateX: -DRIFT };
  return { translateY: -DRIFT };
}

const styles = StyleSheet.create((theme) => ({
  anchor: (placement: TooltipPlacement) => {
    switch (placement) {
      // No wider than a line through the control's middle: the label centers
      // on it and takes only its own width. A wider frame, there even while
      // the label is hidden, went past the screen's edge for a control near
      // it (the dock's last tab) and the page scrolled sideways on phones.
      case 'above':
        return {
          position: 'absolute',
          bottom: '100%',
          left: '50%',
          width: 0,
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
          alignItems: 'flex-start',
          paddingBottom: GAP,
        };
      case 'aboveEnd':
        return {
          position: 'absolute',
          bottom: '100%',
          right: 0,
          alignItems: 'flex-end',
          paddingBottom: GAP,
        };
      case 'below':
        return {
          position: 'absolute',
          top: '100%',
          left: '50%',
          width: 0,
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
  label: (placement: TooltipPlacement, shown: boolean, withKeys: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    paddingVertical: theme.space.xs,
    paddingLeft: theme.space.md,
    // A keycap has its own frame, so it sits closer to the edge.
    paddingRight: withKeys ? theme.space.xs : theme.space.md,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.rule,
    opacity: shown ? 1 : 0,
    transform: [shown ? { translateX: 0 } : drift(placement)],
    _web: {
      width: 'max-content',
      // A long email ends in an ellipsis.
      maxWidth: 216,
      transitionProperty: 'opacity, transform',
      transitionDuration: shown ? '200ms' : '120ms',
      transitionDelay: shown ? '120ms' : '0ms',
      transitionTimingFunction: 'cubic-bezier(0.2, 0, 0, 1)',
    },
  }),
}));
