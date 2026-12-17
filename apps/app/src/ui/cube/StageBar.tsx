import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { StyleSheet, withUnistyles } from 'react-native-unistyles';

import { layoutBar } from '@/core/cube/bar';
import type { Stage, Step } from '@/core/cube/types';
import { formatDuration, type Precision } from '@/core/format/time';

import { Text } from '../components/Text';

/** How the stages are named over the bar: name and time on one line, or the time under the name. */
export type StageLabels = 'auto' | 'stacked';

const INLINE_LABEL_HEIGHT = 24;
const STACKED_LABEL_HEIGHT = 42;
const LABEL_GAP = 8;
const MARK_HEIGHT = 8;
const DOT_HEIGHT = 4;
const DOT_SPACING = 5;
const DOT_RADIUS = 1.1;
const LEGEND_GAP = 12;
const LEGEND_HEIGHT = 18;
const LEGEND_SAMPLE = 16;
/** Each stage begins at a hairline, and its marks a little after it. */
const LEAD = 6;
const LABEL_INSET = 7;

/** Where the marks are when the labels are stacked, for what draws on them (the replay's head). */
export const STAGE_BAR_MARKS_TOP = STACKED_LABEL_HEIGHT + LABEL_GAP;
export const STAGE_BAR_MARK_HEIGHT = MARK_HEIGHT;
/** The marks start this far in. */
export const STAGE_BAR_LEAD = LEAD;
/** The most it can be (labels stacked). */
export const STAGE_BAR_HEIGHT = STAGE_BAR_MARKS_TOP + MARK_HEIGHT + LEGEND_GAP + LEGEND_HEIGHT;

/** Room a label needs on one line: its name, its time, and space after it. */
const inlineRoom = (name: string, time: string) =>
  LABEL_INSET + name.length * 7.4 + 6 + time.length * 9 + 12;
/** Room a label needs with its time under its name. */
const stackedRoom = (name: string, time: string) =>
  LABEL_INSET + Math.max(name.length * 7.4, time.length * 9) + 12;

/**
 * A solve in one line, stage after stage, each from a hairline with its name
 * and time over it: dots are time analyzing, a block is time executing. A
 * stage that is the best so far wears the color of good times. Under it, how
 * long went to each.
 */
export function StageBar({
  steps,
  best,
  precision,
  label,
  labels = 'auto',
}: {
  steps: readonly Pick<Step, 'id' | 'recognition' | 'execution'>[];
  /** The stage, or stages, that are the best so far. */
  best?: Stage | readonly Stage[] | null;
  precision: Precision;
  label?: string;
  labels?: StageLabels;
}) {
  const { t: translate } = useTranslation();
  const [width, setWidth] = useState(0);
  const name = (stage: Stage) => translate(`cube.stages.${stage}`);
  const isBest = (stage: Stage) =>
    typeof best === 'string' ? stage === best : !!best?.includes(stage);
  const timeText = (time: number) => formatDuration(time, precision);
  const layout = (room: typeof inlineRoom) =>
    layoutBar(steps, Math.max(0, width - LEAD), (stage, time) => room(name(stage), timeText(time)));
  const inline = labels === 'auto' ? layout(inlineRoom) : null;
  // On one line only if every name stays over its own stage.
  const oneLine = !!inline && inline.stages.every((stage) => stage.x === stage.start);
  const bar = oneLine && inline ? inline : layout(stackedRoom);
  const labelHeight = oneLine ? INLINE_LABEL_HEIGHT : STACKED_LABEL_HEIGHT;
  const marksTop = labelHeight + LABEL_GAP;

  const analyzing = steps.reduce((sum, step) => sum + step.recognition, 0);
  const executing = steps.reduce((sum, step) => sum + step.execution, 0);
  const totals = [
    { kind: 'recognition', word: translate('cube.analyzing'), time: timeText(analyzing) },
    { kind: 'execution', word: translate('cube.executing'), time: timeText(executing) },
  ] as const;
  const spoken = [
    ...bar.stages.map(({ stage, time }) => `${name(stage)} ${timeText(time)}`),
    ...totals.map(({ word, time }) => `${word} ${time}`),
  ].join(', ');

  return (
    <View
      style={styles.bar(marksTop + MARK_HEIGHT + LEGEND_GAP + LEGEND_HEIGHT)}
      accessibilityRole="image"
      accessibilityLabel={label ? `${label}: ${spoken}` : spoken}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 ? (
        <>
          {bar.stages.map(({ stage, start, x }) => (
            // A label moved off its stage would make the hairline point at the wrong name.
            <View
              key={`tick-${stage}`}
              style={
                x === start
                  ? styles.tick(start, 0, marksTop + MARK_HEIGHT)
                  : styles.tick(start, marksTop - 2, MARK_HEIGHT + 4)
              }
            />
          ))}
          {bar.marks.map(({ step, kind, stage, x, width: markWidth }) =>
            kind === 'recognition' ? (
              <Dots
                key={`${step}-${kind}`}
                left={LEAD + x}
                top={marksTop + (MARK_HEIGHT - DOT_HEIGHT) / 2}
                width={markWidth}
              />
            ) : (
              <View
                key={`${step}-${kind}`}
                style={styles.block(LEAD + x, marksTop, markWidth, isBest(stage))}
              />
            ),
          )}
          {bar.stages.map(({ stage, x, time }) => (
            <View key={stage} style={styles.label(x, oneLine)}>
              <Text variant="caption" tone="graphite" numberOfLines={1}>
                {name(stage)}
              </Text>
              <Text
                variant="bodyStrong"
                tabular
                numberOfLines={1}
                tone={isBest(stage) ? 'good' : 'ink'}
              >
                {timeText(time)}
              </Text>
            </View>
          ))}
          <View style={styles.legend(marksTop + MARK_HEIGHT + LEGEND_GAP)}>
            {totals.map(({ kind, word, time }) => (
              <View key={kind} style={styles.total}>
                {kind === 'recognition' ? (
                  <Dots width={LEGEND_SAMPLE} />
                ) : (
                  <View style={styles.sample} />
                )}
                <Text variant="caption" tone="graphite" numberOfLines={1}>
                  {word}
                </Text>
                <Text variant="caption" tabular numberOfLines={1} style={styles.totalTime}>
                  {time}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

/** Time analyzing: a row of dots, at least one, however short. */
function Dots({ left, top, width }: { left?: number; top?: number; width: number }) {
  const usable = Math.max(0, width - 2 * DOT_RADIUS);
  const count = Math.floor(usable / DOT_SPACING) + 1;
  const spread = count > 1 ? usable / (count - 1) : 0;
  const places = Array.from({ length: count }, (_, index) =>
    count > 1 ? DOT_RADIUS + index * spread : width / 2,
  );
  return (
    <View
      style={left === undefined ? styles.dotsInline(width) : styles.dots(left, top ?? 0, width)}
      pointerEvents="none"
    >
      <DotRow width={Math.max(width, DOT_HEIGHT)} places={places} />
    </View>
  );
}

// The color goes on the drawing, not on each dot: on web a themed child of an svg
// is wrapped in a div, and the svg draws nothing of it.
const DotRow = withUnistyles(
  ({ width, places, fill }: { width: number; places: number[]; fill?: string }) => (
    <Svg width={width} height={DOT_HEIGHT}>
      {places.map((x, index) => (
        <Circle key={index} cx={x} cy={DOT_HEIGHT / 2} r={DOT_RADIUS} fill={fill} />
      ))}
    </Svg>
  ),
  (theme) => ({ fill: theme.colors.graphite }),
);

const styles = StyleSheet.create((theme) => ({
  bar: (height: number) => ({ height, width: '100%' }),
  tick: (left: number, top: number, height: number) => ({
    position: 'absolute',
    left,
    top,
    width: 1,
    height,
    backgroundColor: theme.colors.graphite,
    opacity: 0.4,
  }),
  dots: (left: number, top: number, width: number) => ({
    position: 'absolute',
    left,
    top,
    width: Math.max(width, DOT_HEIGHT),
    height: DOT_HEIGHT,
  }),
  dotsInline: (width: number) => ({ width, height: DOT_HEIGHT }),
  block: (left: number, top: number, width: number, best: boolean) => ({
    position: 'absolute',
    left,
    top,
    width,
    height: MARK_HEIGHT,
    borderRadius: MARK_HEIGHT / 2,
    backgroundColor: best ? theme.good.line : theme.colors.ink,
  }),
  label: (left: number, oneLine: boolean) => ({
    position: 'absolute',
    left: left + LABEL_INSET,
    top: 0,
    flexDirection: oneLine ? 'row' : 'column',
    alignItems: oneLine ? 'baseline' : 'flex-start',
    gap: oneLine ? 6 : 0,
  }),
  legend: (top: number) => ({
    position: 'absolute',
    left: LABEL_INSET,
    right: 0,
    top,
    height: LEGEND_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.lg,
  }),
  total: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sample: {
    width: LEGEND_SAMPLE,
    height: MARK_HEIGHT,
    borderRadius: MARK_HEIGHT / 2,
    backgroundColor: theme.colors.ink,
  },
  totalTime: { fontFamily: theme.fonts.semibold },
}));
