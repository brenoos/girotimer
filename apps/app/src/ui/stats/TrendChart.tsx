import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  type SharedValue,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { scheduleOnRN } from 'react-native-worklets';

import { DNF } from '@/core/stats/averages';

const HEIGHT = 168;
const VERTICAL_PADDING = 12;
/** Room at both ends, so the first and last dots aren't cut by the screen's edge. */
const HORIZONTAL_PADDING = 8;

/** Drawing the lines in, when the chart appears. */
const DRAW_MS = 700;
/** The average follows the solves a moment later. */
const AVERAGE_DELAY_MS = 140;
const DRAW_EASING = Easing.bezier(0.4, 0, 0.2, 1);

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type TrendChartProperties = {
  /** Solve values in ms, oldest first; DNF = Infinity (left as a gap). */
  values: readonly number[];
  /** Rolling average per solve, same length (null/Infinity = no point). */
  average: readonly (number | null)[];
  /** The solve under the finger or the pointer; null when nothing is. */
  selected: number | null;
  onSelect: (index: number | null) => void;
  label: string;
};

/**
 * Solve times over the session, nearly edge to edge: a faint line for each
 * solve, and the rolling average in blue over a breath of it. Dragging
 * sideways (or hovering) picks a solve; its number shows above the chart.
 */
export function TrendChart({ values, average, selected, onSelect, label }: TrendChartProperties) {
  const { theme } = useUnistyles();
  const [width, setWidth] = useState(0);
  const plot = useRef<ComponentRef<typeof View>>(null);

  // The lines draw themselves in from the left once the chart has a width;
  // later solves just extend them.
  const solvesDrawn = useSharedValue(0);
  const averageDrawn = useSharedValue(0);
  const ready = width > 0;
  useEffect(() => {
    if (!ready) return;
    // On the next frame: an animation started as the view mounts may not run on web.
    const frame = requestAnimationFrame(() => {
      solvesDrawn.set(withTiming(1, { duration: DRAW_MS, easing: DRAW_EASING }));
      averageDrawn.set(
        withDelay(AVERAGE_DELAY_MS, withTiming(1, { duration: DRAW_MS, easing: DRAW_EASING })),
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, solvesDrawn, averageDrawn]);

  const count = values.length;
  const inner = Math.max(1, width - 2 * HORIZONTAL_PADDING);
  const select = (x: number) => {
    if (width === 0 || count === 0) return;
    const index = Math.round(((x - HORIZONTAL_PADDING) / inner) * Math.max(1, count - 1));
    onSelect(Math.min(count - 1, Math.max(0, index)));
  };
  const release = () => onSelect(null);

  // Sideways only, so the page still scrolls from here.
  const gesture = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onActivate: (event) => {
      'worklet';
      scheduleOnRN(select, event.x);
    },
    onUpdate: (event) => {
      'worklet';
      scheduleOnRN(select, event.x);
    },
    onFinalize: () => {
      'worklet';
      scheduleOnRN(release);
    },
  });

  // Web: the pointer reads the chart without pressing.
  const handlers = useRef({ select, release });
  useEffect(() => {
    handlers.current = { select, release };
  });
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = plot.current as unknown as HTMLElement | null;
    if (!node) return;
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      handlers.current.select(event.clientX - node.getBoundingClientRect().left);
    };
    const leave = (event: PointerEvent) => {
      if (event.pointerType === 'mouse') handlers.current.release();
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerleave', leave);
    return () => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerleave', leave);
    };
  }, []);

  const finite = values.filter((value) => value !== DNF);
  const lowest = Math.min(...finite);
  const highest = Math.max(...finite);
  const span = highest - lowest || 1;

  const horizontalPosition = (index: number) =>
    count <= 1 ? width / 2 : HORIZONTAL_PADDING + (index / (count - 1)) * inner;
  const verticalPosition = (value: number) =>
    VERTICAL_PADDING + (1 - (value - lowest) / span) * (HEIGHT - 2 * VERTICAL_PADDING);

  /** The path through a series, its drawn length (gaps don't count) and the area under it. */
  const path = (series: readonly (number | null)[]) => {
    let pathData = '';
    let area = '';
    let length = 0;
    let first: { x: number; y: number } | null = null;
    let previous: { x: number; y: number } | null = null;
    const closeArea = () => {
      if (first && previous)
        area += `L${previous.x.toFixed(1)},${HEIGHT}L${first.x.toFixed(1)},${HEIGHT}Z`;
      first = null;
      previous = null;
    };
    series.forEach((value, index) => {
      if (value === null || value === DNF) {
        closeArea();
        return;
      }
      const point = { x: horizontalPosition(index), y: verticalPosition(value) };
      const step = `${previous ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`;
      pathData += step;
      area += step;
      if (previous) length += Math.hypot(point.x - previous.x, point.y - previous.y);
      first ??= point;
      previous = point;
    });
    closeArea();
    return { pathData, area, length: Math.ceil(length) + 1 };
  };

  const bestIndex = values.indexOf(lowest);
  const solvesLine = path(values);
  const averageLine = path(average);
  const selectedValue = selected === null ? null : (average[selected] ?? values[selected] ?? null);
  const selectedX = selected === null ? 0 : horizontalPosition(selected);

  return (
    <GestureDetector gesture={gesture}>
      <View
        ref={plot}
        collapsable={false}
        style={styles.plot}
        accessibilityRole="image"
        accessibilityLabel={label}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {width > 0 && finite.length >= 2 ? (
          <Svg width={width} height={HEIGHT}>
            <FadedArea
              area={averageLine.area}
              drawn={averageDrawn}
              fill={theme.stickers.blue.wash}
            />
            <DrawnPath
              pathData={solvesLine.pathData}
              length={solvesLine.length}
              drawn={solvesDrawn}
              stroke={theme.colors.graphite}
              strokeWidth={1}
              strokeOpacity={0.35}
            />
            <DrawnPath
              pathData={averageLine.pathData}
              length={averageLine.length}
              drawn={averageDrawn}
              stroke={theme.stickers.blue.line}
              strokeWidth={2.5}
              strokeOpacity={1}
            />
            {selected === null ? (
              <Dot
                x={horizontalPosition(bestIndex)}
                y={verticalPosition(lowest)}
                fill={theme.stickers.blue.line}
                drawn={solvesDrawn}
              />
            ) : (
              <>
                <Line
                  x1={selectedX}
                  x2={selectedX}
                  y1={0}
                  y2={HEIGHT}
                  stroke={theme.colors.ink}
                  strokeWidth={1}
                />
                {selectedValue !== null && selectedValue !== DNF ? (
                  <Circle
                    cx={selectedX}
                    cy={verticalPosition(selectedValue)}
                    r={6}
                    fill={theme.stickers.blue.line}
                    stroke={theme.colors.paper}
                    strokeWidth={3}
                  />
                ) : null}
              </>
            )}
          </Svg>
        ) : null}
      </View>
    </GestureDetector>
  );
}

/** A line whose visible part grows with `drawn` (0 to 1), by dashing it. */
function DrawnPath({
  pathData,
  length,
  drawn,
  stroke,
  strokeWidth,
  strokeOpacity,
}: {
  pathData: string;
  length: number;
  drawn: SharedValue<number>;
  stroke: string;
  strokeWidth: number;
  strokeOpacity: number;
}) {
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - drawn.get()),
  }));
  return (
    <AnimatedPath
      d={pathData}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeOpacity={strokeOpacity}
      strokeLinejoin="round"
      strokeLinecap="round"
      fill="none"
      strokeDasharray={[length, length]}
      animatedProps={animatedProps}
    />
  );
}

/** The breath of color under the average, coming in with its line. */
function FadedArea({
  area,
  drawn,
  fill,
}: {
  area: string;
  drawn: SharedValue<number>;
  fill: string;
}) {
  const animatedProps = useAnimatedProps(() => ({ opacity: drawn.get() }));
  return area ? <AnimatedPath d={area} fill={fill} animatedProps={animatedProps} /> : null;
}

/** The best solve, appearing as the line reaches the end. */
function Dot({
  x,
  y,
  fill,
  drawn,
}: {
  x: number;
  y: number;
  fill: string;
  drawn: SharedValue<number>;
}) {
  const animatedProps = useAnimatedProps(() => ({
    opacity: interpolate(drawn.get(), [0.8, 1], [0, 1], 'clamp'),
  }));
  return <AnimatedCircle cx={x} cy={y} r={4} fill={fill} animatedProps={animatedProps} />;
}

const styles = StyleSheet.create(() => ({
  plot: { height: HEIGHT, overflow: 'hidden' },
}));
