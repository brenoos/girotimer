import { router } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { CrossLength } from '@/core/cube/solver/training';
import { crossFigures } from '@/core/drills/records';
import { formatMean } from '@/core/format/time';
import { usePreferences } from '@/state/preferences';
import { CROSS_LENGTHS, useTrainingChoices, type CrossColor } from '@/state/training';

import { Segmented } from '../components/Segmented';
import { Text } from '../components/Text';
import { labeled } from '../labeled';
import { Pill } from './Pill';
import { useTries } from './useTries';

/**
 * The crosses: how long they take, next to the shortest ways, and (with `start`) what
 * to train. On the desk that choice is in the column on the right.
 */
export function CrossPanel({ start }: { start: boolean }) {
  const { t: translate } = useTranslation();
  const precision = usePreferences((store) => store.precision);
  const { tries, complete: known } = useTries(['cross']);
  const figures = useMemo(() => crossFigures(tries), [tries]);
  const mean = known ? formatMean(figures?.mean ?? null, tries.length, precision) : '';
  const rows = figures?.rows ?? [];
  const longest = Math.max(
    0,
    ...rows.map((row) => formatMean(row.mean, row.count, precision).length),
  );

  return (
    <View>
      <View style={styles.head}>
        <View style={styles.hero}>
          <Text
            variant="display"
            tabular
            numberOfLines={1}
            tone={figures ? 'ink' : 'graphite'}
            style={styles.heroValue(mean.length > 5)}
          >
            {mean}
          </Text>
          {figures ? <Text tone="graphite">{translate('training.mean')}</Text> : null}
        </View>
        {start ? (
          <Pill
            label={translate('training.train')}
            kind="primary"
            onPress={() => router.push({ pathname: '/drill', params: { kind: 'cross' } })}
          />
        ) : null}
      </View>
      {known && !figures ? <Text tone="graphite">{translate('training.noCrosses')}</Text> : null}
      {figures && figures.turns !== null && figures.shortest !== null ? (
        <Text tone="graphite" tabular>
          {translate('training.crossTurns', {
            turns: figures.turns.toFixed(1),
            shortest: figures.shortest.toFixed(1),
          })}
        </Text>
      ) : null}
      {rows.length > 0 ? (
        <View style={styles.table}>
          <View style={styles.tableHead} aria-hidden>
            <Text variant="caption" tone="graphite" style={styles.name}>
              {translate('training.columnShortest')}
            </Text>
            <Text variant="caption" tone="graphite" style={styles.turns}>
              {translate('training.columnTurns')}
            </Text>
            <Text variant="caption" tone="graphite" style={styles.headTime(longest)}>
              {translate('training.columnTime')}
            </Text>
          </View>
          {rows.map((row) => {
            const name = translate('training.turns', { count: row.shortest });
            const times = translate('training.timesMet', { count: row.count });
            const time = formatMean(row.mean, row.count, precision);
            return (
              <View
                key={row.shortest}
                accessible
                {...labeled}
                accessibilityLabel={translate('training.crossRow', {
                  name,
                  times,
                  turns: row.turns.toFixed(1),
                  mean: time,
                })}
                style={styles.row}
              >
                <View style={styles.names}>
                  <Text tabular>{name}</Text>
                  <Text variant="caption" tone="graphite" tabular>
                    {times}
                  </Text>
                </View>
                <Text tone="graphite" tabular style={styles.turns}>
                  {row.turns.toFixed(1)}
                </Text>
                <Text tabular numberOfLines={1} style={styles.time(longest)}>
                  {time}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
      {start ? (
        <View style={styles.choice}>
          <CrossChoice />
        </View>
      ) : null}
    </View>
  );
}

/** Which crosses to train: the color, and how many turns the shortest way takes. */
export function CrossChoice() {
  const { t: translate } = useTranslation();
  const { crossColor, crossLength, setCrossColor, setCrossLength } = useTrainingChoices();
  return (
    <>
      <Segmented<CrossColor>
        title={translate('training.color')}
        segments={[
          { value: 'white', label: translate('training.colorWhite') },
          { value: 'any', label: translate('training.colorAny') },
        ]}
        value={crossColor}
        onChange={setCrossColor}
      />
      <Segmented
        title={translate('training.difficulty')}
        segments={CROSS_LENGTHS.map((length) => ({
          value: String(length),
          label: translate(`training.lengths.${length}`),
        }))}
        value={String(crossLength)}
        onChange={(value) =>
          setCrossLength(
            CROSS_LENGTHS.find((length): length is CrossLength => String(length) === value)!,
          )
        }
      />
      <Text variant="caption" tone="graphite" style={styles.note}>
        {translate('training.difficultyNote')}
      </Text>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
    marginTop: theme.space.xl,
  },
  hero: { flexDirection: 'row', alignItems: 'baseline', gap: theme.space.sm, flexShrink: 1 },
  heroValue: (long: boolean) => ({ fontSize: long ? 40 : 56, lineHeight: 64, letterSpacing: -2 }),
  table: { marginTop: theme.space.xl },
  tableHead: { flexDirection: 'row', paddingBottom: theme.space.sm },
  name: { flex: 1 },
  turns: { width: 88, textAlign: 'right' },
  headTime: (longest: number) => ({ width: longest > 6 ? 88 : 72, textAlign: 'right' }),
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderTopWidth: 1,
    borderTopColor: theme.colors.rule,
  },
  names: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    columnGap: theme.space.sm,
  },
  time: (longest: number) => ({
    width: longest > 6 ? 88 : 72,
    textAlign: 'right',
    fontFamily: theme.fonts.semibold,
    fontSize: longest > 6 ? 17 : 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  }),
  choice: { marginTop: theme.space.xl },
  // Segmented carries its own bottom margin.
  note: { marginTop: -theme.space.lg },
}));
