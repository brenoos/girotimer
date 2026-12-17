import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { scheduleOnRN } from 'react-native-worklets';

import type { Stage } from '@/core/cube/types';
import { formatAverage, formatDuration, type Precision } from '@/core/format/time';
import { MEAN_SIZE, type Evolution } from '@/core/stats/stages';
import { axisLabel, axisOf, runsOf, type Point } from '@/core/stats/stagesChart';

import { Text } from '../components/Text';
import { StageHeading } from './StageHeading';
import { StageLegend } from './StageLegend';

const HEIGHT = 168;
const VERTICAL_PADDING = 10;
/** Room for the marks' labels, at the right. */
const LABELS_WIDTH = 44;
/** The lines begin just inside, and end before the labels. */
const START = 2;
const END_GAP = 8;
/** A letter of a caption (a digit takes more) and of a strong body text, on average. */
const CAPTION_LETTER = 6.8;
const CAPTION_DIGIT = 7.2;
const TITLE_LETTER = 8.2;
/** Room for the number of a solve, whether or not there are that many yet. */
const LONGEST_NUMBER = 9999;

/**
 * One stage, solve by solve: a faint line for each solve and the mean of the
 * last twelve in the session's color. Dragging sideways, hovering or (on a
 * computer) the arrow keys read it one by one, at the right of the title.
 */
export function StageTrend({
  evolution,
  numbered,
  stage,
  precision,
}: {
  evolution: Evolution;
  /** Each solve's number is known: the older ones were all counted. Until then none is read. */
  numbered: boolean;
  stage: Stage;
  precision: Precision;
}) {
  const { t: translate } = useTranslation();
  const { theme } = useUnistyles();
  // Charts are blue, whatever the session's color.
  const line = theme.stickers.blue.line;
  const { values, means, first } = evolution;
  const count = values.length;
  const name = translate(`cube.stages.${stage}`);
  const [width, setWidth] = useState(0);
  const plot = useRef<ComponentRef<typeof View>>(null);

  // What is read belongs to what is drawn: another stage or range starts with none.
  const [picked, setPicked] = useState<{ evolution: Evolution; index: number } | null>(null);
  const selected = picked?.evolution === evolution ? picked.index : null;

  const axis = useMemo(() => axisOf(values, means), [values, means]);
  const labels = axis.marks.map((mark) => axisLabel(mark, axis.gap));
  const labelsWidth = Math.max(
    LABELS_WIDTH,
    Math.max(...labels.map((label) => label.length)) * CAPTION_DIGIT + END_GAP,
  );
  const plotEnd = Math.max(0, width - labelsWidth);
  const lineWidth = Math.max(1, plotEnd - END_GAP);
  const horizontalPosition = (index: number) =>
    START + (index / Math.max(1, count - 1)) * lineWidth;
  const verticalPosition = (value: number) =>
    VERTICAL_PADDING +
    (1 - (value - axis.bottom) / (axis.top - axis.bottom)) * (HEIGHT - 2 * VERTICAL_PADDING);

  const { solvesPath, meansPath } = useMemo(() => {
    const at = ({ index, value }: Point) => {
      const x = START + (index / Math.max(1, count - 1)) * lineWidth;
      const y =
        VERTICAL_PADDING +
        (1 - (value - axis.bottom) / (axis.top - axis.bottom)) * (HEIGHT - 2 * VERTICAL_PADDING);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    };
    const pathOf = (series: readonly (number | null)[]) =>
      runsOf(series, lineWidth)
        .map((run) => {
          const [start, ...rest] = run;
          // A point alone between two gaps: a line to itself is a dot.
          const joined = rest.length > 0 ? rest : [start!];
          return `M${at(start!)}${joined.map((point) => `L${at(point)}`).join('')}`;
        })
        .join('');
    return { solvesPath: pathOf(values), meansPath: pathOf(means) };
  }, [values, means, axis, lineWidth, count]);

  const pick = (index: number) =>
    setPicked({ evolution, index: Math.min(count - 1, Math.max(0, index)) });
  const select = (x: number) => {
    if (width === 0 || count === 0 || !numbered) return;
    pick(Math.round(((x - START) / lineWidth) * Math.max(1, count - 1)));
  };
  const release = () => setPicked(null);
  /** With the arrow keys, from the last solve back. */
  const step = (by: number) => {
    if (numbered) pick(selected === null ? count - 1 : selected + by);
  };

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

  // Web: the pointer reads the chart without pressing, and the keys once it
  // has the focus.
  const handlers = useRef({ select, release, step });
  useEffect(() => {
    handlers.current = { select, release, step };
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
    const press = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      handlers.current.step(event.key === 'ArrowLeft' ? -1 : 1);
    };
    const blur = () => handlers.current.release();
    // The keyboard gets here with Tab. A click leaves the focus where it was (the
    // field of a time being typed), and no ring around the chart.
    const down = (event: MouseEvent) => event.preventDefault();
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerleave', leave);
    node.addEventListener('keydown', press);
    node.addEventListener('blur', blur);
    node.addEventListener('mousedown', down);
    return () => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerleave', leave);
      node.removeEventListener('keydown', press);
      node.removeEventListener('blur', blur);
      node.removeEventListener('mousedown', down);
    };
  }, []);

  const readingAt = (index: number) => {
    const value = values[index] ?? null;
    const mean = means[index] ?? null;
    const shown = {
      number: first + index,
      value: value === null ? translate('stages.skipped') : formatDuration(value, precision),
    };
    return mean === null
      ? translate('stages.atSolve', shown)
      : translate('stages.atSolveMean', { ...shown, mean: formatAverage(mean, precision) });
  };
  const lastMean = means[count - 1] ?? null;
  const lastValue = values[count - 1] ?? null;
  const now =
    lastMean !== null
      ? translate('stages.now', { value: formatAverage(lastMean, precision) })
      : translate('stages.lastSolve', {
          value:
            lastValue === null ? translate('stages.skipped') : formatDuration(lastValue, precision),
        });
  const title = translate('stages.evolution', { stage: name });

  // The longest it can get decides where the reading goes, so it never moves.
  const longestTime = formatAverage(axis.top, precision);
  const longestReading = translate('stages.atSolveMean', {
    number: Math.max(LONGEST_NUMBER, first + count - 1),
    value: longestTime,
    mean: longestTime,
  });
  const stacked =
    width > 0 && title.length * TITLE_LETTER + 12 + longestReading.length * CAPTION_LETTER > width;

  const selectedX = selected === null ? 0 : horizontalPosition(selected);
  const selectedValue = selected === null ? null : (means[selected] ?? values[selected] ?? null);

  const made = values.filter((value) => value !== null);
  const label = translate('stages.evolutionOf', {
    stage: name,
    count,
    low: formatDuration(
      made.reduce((low, value) => Math.min(low, value), Infinity),
      precision,
    ),
    high: formatDuration(
      made.reduce((high, value) => Math.max(high, value), 0),
      precision,
    ),
    reading: selected === null ? now : readingAt(selected),
  });

  return (
    <View style={styles.section} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <StageHeading
        title={title}
        detail={selected === null ? now : readingAt(selected)}
        stacked={stacked}
      />
      <GestureDetector gesture={gesture}>
        <View
          ref={plot}
          collapsable={false}
          tabIndex={Platform.OS === 'web' ? 0 : undefined}
          style={styles.plot}
          accessibilityRole="image"
          accessibilityLabel={label}
        >
          {width > 0 ? (
            <>
              <Svg width={width} height={HEIGHT}>
                {axis.marks.map((mark) => (
                  <Line
                    key={mark}
                    x1={0}
                    x2={plotEnd}
                    y1={verticalPosition(mark)}
                    y2={verticalPosition(mark)}
                    stroke={theme.colors.rule}
                    strokeWidth={1}
                  />
                ))}
                <Path
                  d={solvesPath}
                  fill="none"
                  stroke={theme.colors.graphite}
                  strokeOpacity={0.45}
                  strokeWidth={1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Path
                  d={meansPath}
                  fill="none"
                  stroke={line}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {selected === null ? null : (
                  <>
                    <Line
                      x1={selectedX}
                      x2={selectedX}
                      y1={0}
                      y2={HEIGHT}
                      stroke={theme.colors.ink}
                      strokeWidth={1}
                    />
                    {selectedValue === null ? null : (
                      <Circle
                        cx={selectedX}
                        cy={verticalPosition(selectedValue)}
                        r={5}
                        fill={line}
                        stroke={theme.colors.paper}
                        strokeWidth={2}
                      />
                    )}
                  </>
                )}
              </Svg>
              {axis.marks.map((mark, index) => (
                <View key={mark} pointerEvents="none" style={styles.label(verticalPosition(mark))}>
                  <Text variant="caption" tone="graphite" tabular>
                    {labels[index]}
                  </Text>
                </View>
              ))}
            </>
          ) : null}
        </View>
      </GestureDetector>
      <StageLegend
        items={[
          ...(means.some((mean) => mean !== null)
            ? [
                {
                  mark: 'mean' as const,
                  label: translate('stages.meanOf', { count: MEAN_SIZE }),
                },
              ]
            : []),
          { mark: 'solve', label: translate('stages.eachSolve') },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { marginTop: 40 },
  plot: {
    height: HEIGHT,
    marginTop: theme.space.sm,
    // An image has no ring of its own in public/index.html; this is the same one.
    _web: {
      outlineStyle: 'none',
      '_focus-visible': {
        outlineStyle: 'solid',
        outlineWidth: 2,
        outlineColor: theme.colors.ink,
        outlineOffset: 2,
      },
    },
  },
  // Half a line of the caption over the mark.
  label: (y: number) => ({ position: 'absolute', right: 0, top: y - 9 }),
}));
