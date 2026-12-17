import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { summaryOf, type Run } from '@/core/drills/plan';
import { formatMean } from '@/core/format/time';
import { usePreferences } from '@/state/preferences';

import { Text } from '../components/Text';
import { labeled } from '../labeled';
import { CasePicture } from './CasePicture';
import type { Before } from './useRun';

/** At the end of the plan: each case as it was before and as it is now. */
export function Summary({ run, before }: { run: Run; before: Before }) {
  const { t: translate } = useTranslation();
  const precision = usePreferences((store) => store.precision);
  const summary = summaryOf(run, (name) => before(name)?.mean ?? null);
  if (!summary) {
    return (
      <View style={styles.content}>
        <Text tone="graphite">{translate('training.nothingMade')}</Text>
      </View>
    );
  }
  const mean = formatMean(summary.mean, run.results.length, precision);
  const texts = summary.rows.map((row) => ({
    ...row,
    beforeText: formatMean(row.before, before(row.case)?.count ?? 0, precision),
    nowText: formatMean(row.now, row.count, precision),
  }));
  const longest = Math.max(
    ...texts.flatMap(({ beforeText, nowText }) => [beforeText.length, nowText.length]),
  );
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Text variant="display" tabular style={styles.heroValue(mean.length > 5)}>
          {mean}
        </Text>
        <Text tone="graphite">
          {translate('training.meanOfCases', { count: summary.rows.length })}
        </Text>
      </View>
      <View style={styles.head} aria-hidden>
        <View style={styles.name} />
        <Text variant="caption" tone="graphite" style={styles.column(longest)}>
          {translate('training.columnBefore')}
        </Text>
        <Text variant="caption" tone="graphite" style={styles.column(longest)}>
          {translate('training.columnNow')}
        </Text>
      </View>
      {texts.map(({ case: name, before: was, beforeText, nowText, better }) => (
        <View
          key={name}
          accessible
          {...labeled}
          accessibilityLabel={
            was === null
              ? translate('training.summaryFirst', { name, now: nowText })
              : translate('training.summaryRow', { name, before: beforeText, now: nowText })
          }
          style={styles.row}
        >
          <View style={styles.picture}>
            <CasePicture name={name} size={36} />
          </View>
          <Text style={styles.name}>{name}</Text>
          <Text tone="graphite" tabular style={styles.column(longest)}>
            {beforeText}
          </Text>
          <Text tabular tone={better ? 'good' : 'ink'} style={styles.now(longest)}>
            {nowText}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingTop: theme.space.xl,
    paddingHorizontal: theme.space.xl,
    paddingBottom: theme.space.xxl,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    columnGap: theme.space.sm,
  },
  heroValue: (long: boolean) => ({ fontSize: long ? 44 : 56, lineHeight: 64, letterSpacing: -2 }),
  head: {
    flexDirection: 'row',
    marginTop: theme.space.lg,
    paddingBottom: theme.space.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    borderTopWidth: 1,
    borderTopColor: theme.colors.rule,
  },
  picture: { width: 44 },
  name: { flex: 1 },
  column: (longest: number) => ({ width: longest > 6 ? 88 : 72, textAlign: 'right' }),
  now: (longest: number) => ({
    width: longest > 6 ? 88 : 72,
    textAlign: 'right',
    fontFamily: theme.fonts.semibold,
    fontSize: longest > 6 ? 17 : 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  }),
}));
