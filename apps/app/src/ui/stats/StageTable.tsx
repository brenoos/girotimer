import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { STAGES, type Stage } from '@/core/cube/types';
import { formatAverage, formatDuration, type Precision } from '@/core/format/time';
import type { StageSummary } from '@/core/stats/stages';
import { highlighted, type PressState } from '@/ui/press';

import { Text } from '../components/Text';

const BAR_GAP = 2;
const BLOCK_PADDING = 8;
/** Room a percentage needs inside its block. */
const labelRoom = (text: string) => text.length * 8.4 + BLOCK_PADDING + 4;

/**
 * How a solve is divided: one bar with the share of each stage and, under it,
 * the table. Pressing a row (or its block) puts the stage in focus, in ink.
 * Without `stages` (still reading), only the frame.
 */
export function StageTable({
  stages,
  focus,
  onFocus,
  precision,
}: {
  stages: readonly StageSummary[] | null;
  focus: Stage;
  onFocus: (stage: Stage) => void;
  precision: Precision;
}) {
  const { t: translate } = useTranslation();
  const rows = STAGES.map((stage) => {
    const summary = stages?.find((each) => each.stage === stage);
    const best = summary?.best ?? null;
    return {
      stage,
      name: translate(`cube.stages.${stage}`),
      share: summary ? summary.percentage : null,
      mean: summary ? formatAverage(summary.mean, precision) : '',
      percentage: summary ? `${summary.percentage}%` : '',
      best: best === null ? (summary ? '–' : '') : formatDuration(best, precision),
    };
  });
  // One size for the whole table, so the columns stay even.
  const longest = Math.max(...rows.flatMap(({ mean, best }) => [mean.length, best.length]));

  return (
    <View>
      <ShareBar
        shares={rows.map(({ stage, share }) => ({ stage, share }))}
        label={rows
          .map(({ name, share }) => translate('stages.shareOf', { stage: name, share }))
          .join(', ')}
        focus={focus}
        onFocus={onFocus}
      />
      <View style={styles.head}>
        <View style={styles.name} />
        <Text variant="caption" tone="graphite" style={styles.headTime(longest)}>
          {translate('stages.columnMean')}
        </Text>
        <Text variant="caption" tone="graphite" style={styles.headShare(longest)}>
          {translate('stages.columnShare')}
        </Text>
        <Text variant="caption" tone="graphite" style={styles.headTime(longest)}>
          {translate('stages.columnBest')}
        </Text>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={translate('stages.focus')}>
        {rows.map(({ stage, name, mean, share, percentage, best }) => (
          <View key={stage} style={styles.line}>
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel={
                share === null
                  ? name
                  : best === '–'
                    ? translate('stages.rowSkipped', { stage: name, mean, share })
                    : translate('stages.row', { stage: name, mean, share, best })
              }
              aria-checked={stage === focus}
              onPress={() => onFocus(stage)}
              style={(state: PressState) => styles.row(highlighted(state))}
            >
              <View style={styles.name}>
                <View style={styles.key(stage === focus)} />
                <Text
                  variant={stage === focus ? 'bodyStrong' : 'body'}
                  tone={stage === focus ? 'ink' : 'graphite'}
                  numberOfLines={1}
                >
                  {name}
                </Text>
              </View>
              <Text tabular numberOfLines={1} style={styles.time(longest)}>
                {mean}
              </Text>
              <Text tabular numberOfLines={1} tone="graphite" style={styles.share(longest)}>
                {percentage}
              </Text>
              <Text
                tabular
                numberOfLines={1}
                tone={best === '–' ? 'graphite' : 'good'}
                style={styles.time(longest)}
              >
                {best}
              </Text>
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * The four shares in one line. Its blocks answer the pointer only: the keyboard
 * and screen readers have the rows right under it, with the same words.
 */
function ShareBar({
  shares,
  label,
  focus,
  onFocus,
}: {
  shares: readonly { stage: Stage; share: number | null }[];
  label: string;
  focus: Stage;
  onFocus: (stage: Stage) => void;
}) {
  const [width, setWidth] = useState(0);
  const shown = shares.filter(({ share }) => share !== null && share > 0);
  const room = width - BAR_GAP * Math.max(0, shown.length - 1);

  return (
    <View
      style={styles.bar}
      accessibilityRole="image"
      accessibilityLabel={shown.length > 0 ? label : undefined}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {shown.map(({ stage, share }, index) => (
        <Pressable
          key={stage}
          accessible={false}
          tabIndex={-1}
          hitSlop={{ top: 6, bottom: 6 }}
          onPress={() => onFocus(stage)}
          style={styles.block(share!, stage === focus, index === 0, index === shown.length - 1)}
        >
          {(room * share!) / 100 >= labelRoom(`${share}%`) ? (
            <Text
              variant="caption"
              tabular
              numberOfLines={1}
              style={styles.blockLabel(stage === focus)}
            >
              {`${share}%`}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

/** Long times (a minute or more) step down, and take their room from the share's column. */
const timeWidth = (longest: number) => (longest > 6 ? (longest > 8 ? 84 : 78) : 72);
const shareWidth = (longest: number) => (longest > 6 ? { xs: 44, sm: 60 } : { xs: 56, sm: 64 });
const timeSize = (longest: number) => (longest > 8 ? 14 : longest > 6 ? 17 : longest > 5 ? 19 : 22);

const styles = StyleSheet.create((theme) => ({
  bar: { flexDirection: 'row', gap: BAR_GAP, height: 32, marginTop: theme.space.lg },
  block: (share: number, focused: boolean, first: boolean, last: boolean) => ({
    flexGrow: share,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    justifyContent: 'center',
    paddingLeft: BLOCK_PADDING,
    borderTopLeftRadius: first ? 8 : 4,
    borderBottomLeftRadius: first ? 8 : 4,
    borderTopRightRadius: last ? 8 : 4,
    borderBottomRightRadius: last ? 8 : 4,
    backgroundColor: focused ? theme.colors.ink : theme.colors.markQuiet,
    overflow: 'hidden',
    _web: {
      transitionProperty: 'background-color',
      transitionDuration: `${theme.motion.quick}ms`,
    },
  }),
  blockLabel: (focused: boolean) => ({
    fontFamily: theme.fonts.semibold,
    color: focused ? theme.colors.paper : theme.colors.ink,
  }),
  head: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: theme.space.lg,
    paddingBottom: theme.space.sm,
  },
  headTime: (longest: number) => ({ width: timeWidth(longest), textAlign: 'right' }),
  headShare: (longest: number) => ({ width: shareWidth(longest), textAlign: 'right' }),
  line: { borderTopWidth: 1, borderTopColor: theme.colors.rule },
  // The numbers end at the page's edge; the pressed fill reaches past it.
  row: (pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 51,
    marginHorizontal: -theme.space.sm,
    paddingHorizontal: theme.space.sm,
    borderRadius: theme.radius.md,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  name: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  key: (focused: boolean) => ({
    width: 12,
    height: 12,
    borderRadius: 4,
    backgroundColor: focused ? theme.colors.ink : theme.colors.markQuiet,
  }),
  time: (longest: number) => ({
    width: timeWidth(longest),
    textAlign: 'right',
    fontFamily: theme.fonts.semibold,
    fontSize: timeSize(longest),
    lineHeight: 28,
    letterSpacing: -0.4,
  }),
  share: (longest: number) => ({
    width: shareWidth(longest),
    textAlign: 'right',
    fontFamily: theme.fonts.semibold,
    fontSize: Math.max(17, timeSize(longest)) - (longest > 8 ? 3 : 0),
    lineHeight: 28,
    letterSpacing: -0.4,
  }),
}));
