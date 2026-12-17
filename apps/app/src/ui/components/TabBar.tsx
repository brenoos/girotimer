import type { BottomTabBarProps } from 'expo-router/js-tabs';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  StyleSheet as NativeStyleSheet,
  Platform,
  Pressable,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  FadeIn,
  LinearTransition,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';

import { fitDock } from '@/core/dockFit';
import { widthOf } from '@/core/share/widths';
import { useFocusMode } from '@/state/focus';
import { timerTouch } from '@/state/timerTouch';
import { useZen } from '@/state/zen';
import { usePhoneLying } from '@/ui/desk/shape';
import { highlighted, type PressState } from '@/ui/press';

import { away as awayStyle, fading, reach, reachProp } from '../fade';
import { motion, space, type as typeTokens } from '../tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { Tooltip, type TooltipPlacement } from './Tooltip';
import { useTooltipTrigger } from './tooltipTrigger';

const icons: Record<string, IconName> = {
  index: 'timer',
  history: 'times',
  stats: 'stats',
  practice: 'train',
};

const layout = LinearTransition.duration(motion.base);

type TabOptions = BottomTabBarProps['descriptors'][string]['options'];

/**
 * A route kept out of the dock (`href: null`, like `sessions`). Since
 * expo-router 58.1 it stays in the navigator's routes, marked the way React
 * Navigation's own tab bar skips it; before, it was `hidden`.
 */
function isHidden(options: TabOptions): boolean {
  if ((options as { hidden?: boolean }).hidden) return true;
  return NativeStyleSheet.flatten(options.tabBarItemStyle)?.display === 'none';
}

/**
 * Compact dock centered at the bottom. Only the active tab shows its name,
 * inside an ink pill; the others are icons, which name themselves above when
 * held down (or under the pointer). When the measured dock exceeds the
 * viewport margin (`dockFit.ts`), it drops the active label first and then
 * tightens gap and horizontal padding in token steps down to 44 px targets.
 */
export function TabBar(properties: BottomTabBarProps) {
  // A phone lying down has no dock on the timer, nor room kept for one.
  const lying = usePhoneLying();
  const { state } = properties;
  return lying && state.routes[state.index]?.name === 'index' ? null : <Dock {...properties} />;
}

function Dock({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  // Focus mode (timer held or running): the dock fades out but keeps its space.
  // Zen mode takes it away the same way.
  const timing = useFocusMode((store) => store.active);
  const zen = useZen((store) => store.active);
  const away = timing || zen;
  const { width: viewportWidth, fontScale } = useWindowDimensions();
  const [measuredLabelWidths, setMeasuredLabelWidths] = useState<Record<string, number>>({});

  // What it fades and touches follow the timer on the UI thread (see `timerTouch`).
  const fade = useAnimatedStyle(() => {
    const hidden = zen || timerTouch.timing.get();
    return {
      opacity: withTiming(hidden ? 0 : 1, { duration: motion.base, ...fading }),
      ...reach(!hidden, false),
    };
  });

  const routes = state.routes.filter((route) => !isHidden(descriptors[route.key]!.options));
  const focusedKey = state.routes[state.index]?.key;
  const labels = routes.map((route) => {
    const { options } = descriptors[route.key]!;
    return typeof options.title === 'string' ? options.title : route.name;
  });
  const activeLabel = labels[routes.findIndex((route) => route.key === focusedKey)] ?? '';
  const activeMeasurementKey = `${fontScale}:${activeLabel}`;
  const estimatedActiveLabelWidth =
    widthOf(activeLabel) * typeTokens.bodyStrong.fontSize * Math.max(1, fontScale);
  const activeLabelWidth = measuredLabelWidths[activeMeasurementKey] ?? estimatedActiveLabelWidth;
  const fit = fitDock({
    viewportWidth,
    activeLabelWidth,
    tabCount: routes.length,
  });

  return (
    <Animated.View
      style={[styles.bar(zen), fade]}
      pointerEvents={reachProp(!away, false)}
      accessibilityElementsHidden={zen}
      importantForAccessibility={zen ? 'no-hide-descendants' : 'auto'}
    >
      {/* Hidden ruler clipped to 0x0 so label measurements never widen the page on web. */}
      <View
        style={styles.measureClip}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <View style={styles.measurePlane}>
          {routes.map((route, index) => {
            const label = labels[index]!;
            const measurementKey = `${fontScale}:${label}`;
            return (
              <View
                key={`${route.key}:${measurementKey}`}
                onLayout={(event) => {
                  const measuredWidth = event.nativeEvent.layout.width;
                  if (measuredWidth <= 0) return;
                  setMeasuredLabelWidths((previous) => {
                    const existingWidth = previous[measurementKey];
                    if (
                      existingWidth !== undefined &&
                      Math.abs(existingWidth - measuredWidth) < 0.25
                    ) {
                      return previous;
                    }
                    return { ...previous, [measurementKey]: measuredWidth };
                  });
                }}
              >
                <Text variant="bodyStrong" numberOfLines={1}>
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      <View accessibilityRole="tablist" style={styles.dock(fit.dockGap, fit.dockPaddingHorizontal)}>
        {routes.map((route, index) => {
          const label = labels[index]!;
          const focused = route.key === focusedKey;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              if (Platform.OS !== 'web') void Haptics.selectionAsync();
              navigateToTab(route.key);
            }
          };

          return (
            <TabItem
              key={route.key}
              label={label}
              icon={icons[route.name] ?? 'timer'}
              focused={focused}
              showLabel={fit.showLabel}
              minimumWidth={fit.itemMinimumWidth}
              paddingHorizontal={
                focused ? fit.activeItemPaddingHorizontal : fit.inactiveItemPaddingHorizontal
              }
              horizontalHitSlop={fit.dockGap > 0 ? space.xs : 0}
              onPress={onPress}
              // The tabs at the ends name themselves from their edge, inside the screen.
              placement={
                index === 0 ? 'aboveStart' : index === routes.length - 1 ? 'aboveEnd' : 'above'
              }
            />
          );
        })}
      </View>
    </Animated.View>
  );
}

function TabItem({
  label,
  icon,
  focused,
  showLabel,
  minimumWidth,
  paddingHorizontal,
  horizontalHitSlop,
  onPress,
  placement,
}: {
  label: string;
  icon: IconName;
  focused: boolean;
  showLabel: boolean;
  minimumWidth: number;
  paddingHorizontal: number;
  horizontalHitSlop: number;
  onPress: () => void;
  placement: TooltipPlacement;
}) {
  // Held down, a tab without a visible label says its name and doesn't open.
  const [held, setHeld] = useState(false);
  const pointer = useTooltipTrigger();
  const labelVisible = focused && showLabel;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      aria-selected={focused}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={() => {
        if (labelVisible) return;
        if (Platform.OS !== 'web') void Haptics.selectionAsync();
        setHeld(true);
      }}
      delayLongPress={350}
      onPressOut={() => setHeld(false)}
      {...pointer.handlers}
      hitSlop={{
        top: space.xs,
        bottom: space.xs,
        left: horizontalHitSlop,
        right: horizontalHitSlop,
      }}
    >
      {(state: PressState) => (
        <Animated.View
          layout={layout}
          style={styles.item(focused, highlighted(state), minimumWidth, paddingHorizontal)}
        >
          <Tooltip
            label={label}
            shown={!labelVisible && (held || pointer.shown)}
            placement={placement}
          />
          <Icon name={icon} tone={focused ? 'paper' : 'graphite'} size={22} active={focused} />
          {labelVisible ? (
            <Animated.View entering={FadeIn.duration(motion.base)}>
              <Text variant="bodyStrong" tone="paper" numberOfLines={1}>
                {label}
              </Text>
            </Animated.View>
          ) : null}
        </Animated.View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create((theme, runtime) => ({
  bar: (zen: boolean) => ({
    backgroundColor: theme.colors.paper,
    alignItems: 'center',
    paddingTop: theme.space.sm,
    paddingBottom: Math.max(runtime.insets.bottom, theme.space.lg),
    _web: awayStyle(zen),
  }),
  measureClip: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 0,
    height: 0,
    overflow: 'hidden',
    opacity: 0,
  },
  measurePlane: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 2000,
    alignItems: 'flex-start',
  },
  dock: (dockGap: number, dockPaddingHorizontal: number) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: dockGap,
    paddingVertical: theme.space.xs,
    paddingHorizontal: dockPaddingHorizontal,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.rule,
  }),
  item: (focused: boolean, pressed: boolean, minimumWidth: number, paddingHorizontal: number) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.sm,
    height: 44,
    // Measured per viewport and label width in `src/core/dockFit.ts`, never below 44 px.
    minWidth: minimumWidth,
    justifyContent: 'center',
    paddingHorizontal,
    borderRadius: theme.radius.pill,
    backgroundColor: focused ? theme.colors.ink : pressed ? theme.colors.wash : 'transparent',
  }),
}));
