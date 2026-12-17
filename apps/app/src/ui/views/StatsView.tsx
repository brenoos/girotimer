import { asc, eq } from 'drizzle-orm';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { formatAverage, formatDuration, formatSolve } from '@/core/format/time';
import { DNF, solveValue } from '@/core/stats/averages';
import { measureName, measuresFor } from '@/core/stats/measures';
import { histogram, median, rollingAverages } from '@/core/stats/series';
import { computeSessionStats } from '@/core/stats/session';
import { useActiveSession, useDatabase } from '@/db/DatabaseProvider';
import { useLiveQuery } from '@/db/firstLoad';
import { listedSolve, solves } from '@/db/schema';
import { usePreferences } from '@/state/preferences';
import { EmptyState } from '@/ui/components/EmptyState';
import { Screen } from '@/ui/components/Screen';
import { Segmented } from '@/ui/components/Segmented';
import { SessionHeader } from '@/ui/components/SessionHeader';
import { Text } from '@/ui/components/Text';
import { useDocumentTitle } from '@/ui/documentTitle';
import { hasKeyboard } from '@/ui/keyboard';
import { highlighted, type PressState } from '@/ui/press';
import { AnalysisSoon } from '@/ui/stats/AnalysisSoon';
import { DistributionChart } from '@/ui/stats/DistributionChart';
import { StagesPanel } from '@/ui/stats/StagesPanel';
import { useStagesChoice, type StatsTab } from '@/ui/stats/stagesChoice';
import { TrendChart } from '@/ui/stats/TrendChart';
import { useStagedSolves } from '@/ui/stats/useStagedSolves';

/** How many recent solves the trend chart draws. */
const TREND_WINDOW = 300;
/** More solves, more bars: about 1.5 × √count, between 4 and 16. */
const binsFor = (count: number) => Math.min(16, Math.max(4, Math.round(Math.sqrt(count) * 1.5)));

/**
 * Session statistics: the trend with the current average above it, one table
 * of current and best results, and how the times spread. Dragging over the
 * trend reads it solve by solve; pressing a result shares it. `panel` sits in
 * the desk's ledger (wide web), without the title and session the desk shows.
 * A session with solves made with a smart cube also has them by stage, in a
 * second view; all this is then the first one. `wide` lays the averages out in
 * two columns, for the panel along the bottom of a tablet standing up: the trend
 * beside the table, the distribution beside the numbers. Over the numbers, once
 * there are any, a block says the analysis of them is coming.
 */
export function StatsView({ layout, wide = false }: { layout: 'page' | 'panel'; wide?: boolean }) {
  const panel = layout === 'panel';
  const { t: translate } = useTranslation();
  useDocumentTitle(panel ? null : translate('tabs.stats'));
  const session = useActiveSession();
  const precision = usePreferences((state) => state.precision);
  const longAverages = usePreferences((state) => state.longAverages);
  const database = useDatabase();
  const { data } = useLiveQuery(
    database
      .select(listedSolve)
      .from(solves)
      .where(eq(solves.sessionId, session.id))
      .orderBy(asc(solves.createdAt)),
    [session.id],
  );
  const staged = useStagedSolves(session);
  const tab = useStagesChoice((state) => state.tab);
  const setTab = useStagesChoice((state) => state.setTab);
  // Until it's known whether this session has any, what was chosen stands.
  const hasStages = staged.known ? staged.solves.length > 0 : tab === 'stages';
  const shownTab = hasStages ? tab : 'averages';
  /** The solve read on the trend, within its window. */
  const [selected, setSelected] = useState<number | null>(null);
  // Until the trend has been read once, a line under it says it can be.
  const trendRead = usePreferences((store) => store.trendRead);
  const setTrendRead = usePreferences((store) => store.setTrendRead);
  const select = (index: number | null) => {
    // Once the finger or the pointer lets go: the page doesn't move under it.
    if (index === null && selected !== null && !trendRead) setTrendRead(true);
    setSelected(index);
  };

  // Headline first: ao5, or mo3 for 6x6 and 7x7.
  const measures = useMemo(
    () => measuresFor(session.puzzle, longAverages),
    [session.puzzle, longAverages],
  );
  const headline = measures[0]!;
  const headlineName = measureName(headline);

  const view = useMemo(() => {
    const stats = computeSessionStats(data, measures);
    const values = data.map(solveValue);
    const rolling = rollingAverages(data, headline.size, headline.kind);
    const from = Math.max(0, data.length - TREND_WINDOW);
    const finite = values.filter((value) => value !== DNF);
    return {
      stats,
      from,
      trend: { values: values.slice(from), average: rolling.slice(from) },
      bins: histogram(values, binsFor(finite.length)),
      median: median(finite),
    };
  }, [data, measures, headline]);

  const { stats, trend } = view;
  const average = (ms: number | null | undefined) => formatAverage(ms ?? null, precision);
  const single = (ms: number | null) => (ms === null ? '–' : formatDuration(ms, precision));
  const last = data[data.length - 1];

  // Above the trend: the solve being read, or where the session is now. Until
  // there are enough solves for an average, the last time.
  const reading = selected !== null && selected < trend.values.length ? selected : null;
  const readAverage = reading === null ? stats.current[headlineName] : trend.average[reading];
  const shownSolve = reading === null ? last : data[view.from + reading];
  const usesAverage = readAverage !== null && readAverage !== undefined;
  const shownValue = usesAverage
    ? average(readAverage)
    : shownSolve
      ? formatSolve(shownSolve.timeMs, shownSolve.penalty, precision)
      : '–';
  const shownName = usesAverage ? headlineName : translate('share.single');
  const shownLabel =
    reading === null
      ? shownName
      : translate('stats.atSolve', { name: shownName, number: view.from + reading + 1 });

  const share = (kind: string, pick: 'current' | 'best') =>
    router.push({ pathname: '/share', params: { kind, pick } });
  const rows = [
    {
      kind: 'single',
      name: translate('share.single'),
      current: last ? formatSolve(last.timeMs, last.penalty, precision) : '–',
      best: single(stats.best),
    },
    ...measures.map((measure) => {
      const name = measureName(measure);
      return {
        kind: name,
        name,
        current: average(stats.current[name]),
        best: average(stats.bestAverages[name]?.value),
      };
    }),
  ];

  const count = (
    <Text variant="body" tone="graphite" tabular>
      {translate('stats.solveCount', { count: stats.count })}
    </Text>
  );

  const header = (
    <View style={styles.session(panel)}>
      {panel ? null : <SessionHeader />}
      {stats.count > 0 ? count : null}
    </View>
  );
  const tabs = hasStages ? (
    <View style={styles.tabs(panel, shownTab)}>
      <Segmented<StatsTab>
        title={translate('stages.view')}
        hideTitle
        segments={[
          { value: 'averages', label: translate('stages.averages') },
          { value: 'stages', label: translate('stages.title') },
        ]}
        value={shownTab}
        onChange={setTab}
      />
    </View>
  ) : null;

  return (
    <Screen title={panel ? undefined : translate('tabs.stats')} panel={panel}>
      {/* In the panel the choice comes first, so it stays in place: stages say their own count. */}
      {panel ? tabs : header}
      {panel ? (shownTab === 'averages' ? header : null) : tabs}
      {(shownTab === 'stages' ? staged.known : stats.count > 0) ? <AnalysisSoon /> : null}

      {shownTab === 'stages' ? (
        staged.known ? (
          <StagesPanel solves={staged.solves} complete={staged.complete} />
        ) : null
      ) : stats.count === 0 ? (
        <EmptyState
          title={translate('stats.emptyTitle')}
          body={translate('stats.emptyBody')}
          centered={wide}
        />
      ) : (
        <>
          <View style={styles.pair(wide)}>
            <View style={styles.half(wide)}>
              <View style={styles.hero}>
                <Text variant="display" tabular numberOfLines={1} style={styles.heroValue}>
                  {shownValue}
                </Text>
                <Text variant="body" tone="graphite" tabular numberOfLines={1}>
                  {shownLabel}
                </Text>
              </View>
              {trend.values.filter((value) => value !== DNF).length >= 2 ? (
                <>
                  <View style={styles.trend(panel, wide)}>
                    <TrendChart
                      values={trend.values}
                      average={trend.average}
                      selected={reading}
                      onSelect={select}
                      label={translate('stats.trendOf', { count: trend.values.length })}
                    />
                  </View>
                  {trendRead ? null : (
                    <Text variant="caption" tone="graphite" style={styles.trendHint}>
                      {translate(hasKeyboard ? 'stats.trendHintPointer' : 'stats.trendHint')}
                    </Text>
                  )}
                </>
              ) : null}
            </View>

            <View style={styles.half(wide)}>
              <View style={styles.table(wide)}>
                <View style={styles.tableHead}>
                  <View style={styles.name} />
                  <Text variant="caption" tone="graphite" style={styles.head}>
                    {translate('stats.current')}
                  </Text>
                  <Text variant="caption" tone="graphite" style={styles.head}>
                    {translate('stats.best')}
                  </Text>
                </View>
                {rows.map((row) => (
                  <View key={row.kind} style={styles.tableRow}>
                    <Text variant="body" tone="graphite" style={styles.name}>
                      {row.name}
                    </Text>
                    <Result
                      value={row.current}
                      label={`${row.name}, ${translate('stats.current')}: ${row.current}`}
                      hint={translate('stats.shareAverage', { name: row.name })}
                      onPress={() => share(row.kind, 'current')}
                    />
                    <Result
                      value={row.best}
                      best
                      label={`${row.name}, ${translate('stats.best')}: ${row.best}`}
                      hint={translate('stats.shareAverage', { name: row.name })}
                      onPress={() => share(row.kind, 'best')}
                    />
                  </View>
                ))}
              </View>
            </View>
          </View>

          <View style={styles.pair(wide)}>
            {view.bins.length > 1 ? (
              <View style={styles.distribution(wide)}>
                <View style={styles.heading}>
                  <Text variant="bodyStrong" accessibilityRole="header">
                    {translate('stats.distribution')}
                  </Text>
                  <Text variant="caption" tone="graphite" tabular>
                    {translate('stats.medianValue', { value: average(view.median) })}
                  </Text>
                </View>
                <DistributionChart bins={view.bins} median={view.median} precision={precision} />
              </View>
            ) : null}

            <View style={styles.numbers(wide)}>
              <Number label={translate('stats.mean')} value={average(stats.mean)} />
              <Number
                label={translate('stats.deviation')}
                value={single(stats.standardDeviation)}
              />
              <Number label={translate('stats.worst')} value={single(stats.worst)} tone="bad" />
              <Number
                label={translate('stats.dnfs')}
                value={String(stats.count - stats.validCount)}
              />
            </View>
          </View>
        </>
      )}
    </Screen>
  );
}

/** A result of the table. Pressing it shares it; a missing one does nothing. */
function Result({
  value,
  best = false,
  label,
  hint,
  onPress,
}: {
  value: string;
  best?: boolean;
  label: string;
  hint: string;
  onPress: () => void;
}) {
  const missing = value === '–';
  return (
    <Pressable
      accessibilityRole={missing ? undefined : 'button'}
      accessibilityLabel={label}
      accessibilityHint={missing ? undefined : hint}
      disabled={missing}
      onPress={onPress}
      style={(state: PressState) => styles.result(!missing && highlighted(state))}
    >
      <Text
        tabular
        numberOfLines={1}
        tone={missing ? 'graphite' : best && value !== 'DNF' ? 'good' : 'ink'}
        style={styles.value(value.length > 7)}
      >
        {value}
      </Text>
    </Pressable>
  );
}

function Number({ label, value, tone }: { label: string; value: string; tone?: 'bad' }) {
  return (
    <View>
      <Text variant="caption" tone="graphite">
        {label}
      </Text>
      <Text
        tabular
        tone={value === '–' ? 'graphite' : (tone ?? 'ink')}
        style={styles.value(value.length > 7)}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  session: (panel: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.md,
    marginTop: panel ? 0 : -theme.space.md,
  }),
  // Segmented carries its own bottom margin, and what comes next the same on top.
  tabs: (panel: boolean, tab: StatsTab) => ({
    marginTop: panel ? 0 : theme.space.xl,
    marginBottom: panel && tab === 'averages' ? 0 : -theme.space.xl,
  }),
  hero: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    columnGap: theme.space.sm,
    marginTop: theme.space.xl,
  },
  heroValue: { fontSize: 56, lineHeight: 64, letterSpacing: -2 },
  // Edge to edge: out of the page's margin (or the panel's).
  trend: (panel: boolean, wide: boolean) => ({
    marginTop: theme.space.sm,
    // Two columns: out of the margin on the left only, the table is on the right.
    marginLeft: panel ? -theme.space.lg : -theme.space.xl,
    marginRight: wide ? 0 : panel ? -theme.space.lg : -theme.space.xl,
  }),
  table: (wide: boolean) => ({ marginTop: wide ? theme.space.xl : theme.space.xxl }),
  // Plain blocks one under the other, unless `wide`.
  pair: (wide: boolean) =>
    wide ? { flexDirection: 'row', columnGap: theme.space.xxxl, alignItems: 'flex-start' } : {},
  half: (wide: boolean) => (wide ? { flex: 1, minWidth: 0 } : {}),
  trendHint: { marginTop: theme.space.sm },
  tableHead: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingBottom: theme.space.sm,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderTopWidth: 1,
    borderTopColor: theme.colors.rule,
  },
  name: { flex: 1 },
  head: { width: 96, textAlign: 'right' },
  // The numbers end at the page's edge; the pressed fill reaches past it.
  result: (pressed: boolean) => ({
    width: 104,
    height: 44,
    marginRight: -theme.space.sm,
    paddingRight: theme.space.sm,
    alignItems: 'flex-end',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  // Web can't shrink text to fit: times of ten minutes or more step down.
  value: (long: boolean) => ({
    fontFamily: theme.fonts.semibold,
    fontSize: long ? 17 : 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  }),
  distribution: (wide: boolean) => ({
    ...(wide ? { flex: 1, minWidth: 0 } : {}),
    marginTop: theme.space.xxl,
    gap: theme.space.md,
  }),
  heading: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: theme.space.md,
  },
  numbers: (wide: boolean) => ({
    ...(wide ? { flex: 1, minWidth: 0 } : {}),
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: theme.space.lg,
    rowGap: theme.space.md,
    marginTop: theme.space.xxl,
  }),
}));
