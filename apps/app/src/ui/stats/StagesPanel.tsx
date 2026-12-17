import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { formatAverage } from '@/core/format/time';
import {
  evolutionOf,
  RANGES,
  slowestCases,
  solvesIn,
  solvesNeeded,
  summarize,
  type Range,
} from '@/core/stats/stages';
import { usePreferences } from '@/state/preferences';
import { highlighted, type PressState } from '@/ui/press';

import { Text } from '../components/Text';
import { labeled } from '../labeled';
import { SlowestCases } from './SlowestCases';
import { useStagesChoice } from './stagesChoice';
import { StageSpreads } from './StageSpreads';
import { StageSteps } from './StageSteps';
import { StageTable } from './StageTable';
import { StageTrend } from './StageTrend';
import { stepName } from './stageText';
import type { StagedSolves } from './useStagedSolves';

/** How many of the slowest cases are listed. */
const SLOWEST = 3;
/** With fewer solves there is no "half in the middle" to speak of. */
const ENOUGH_TO_SPREAD = 4;

/**
 * The session's solves with a smart cube, by the stages of CFOP: how the time
 * is divided, how the stage in focus evolved, where the pauses are, what varies
 * and the cases that take longest. While the turns are still being read, only
 * the frame: no number shows before it's the right one.
 */
export function StagesPanel({ solves, complete }: Pick<StagedSolves, 'solves' | 'complete'>) {
  const { t: translate } = useTranslation();
  const precision = usePreferences((state) => state.precision);
  const { range, focus, setRange, setFocus } = useStagesChoice();

  const ready = complete || solves.length >= solvesNeeded(range);
  const summary = useMemo(
    () => (ready ? summarize(solvesIn(solves, range)) : null),
    [ready, solves, range],
  );
  const evolution = useMemo(
    () => (ready ? evolutionOf(solves, focus, range) : null),
    [ready, solves, focus, range],
  );
  // Of every solve: in the last 12 almost no case comes back.
  const slowest = useMemo(
    () => (complete ? slowestCases(solves, SLOWEST) : []),
    [complete, solves],
  );
  const drawable = (evolution?.values.filter((value) => value !== null).length ?? 0) >= 2;
  const mean = summary ? formatAverage(summary.mean, precision) : '';

  return (
    <View>
      <View style={styles.hero}>
        <Text variant="display" tabular numberOfLines={1} style={styles.heroValue(mean.length > 7)}>
          {mean}
        </Text>
        {summary ? (
          <Text variant="body" tone="graphite">
            {translate('stages.mean')}
          </Text>
        ) : null}
      </View>
      <View style={styles.scope}>
        <Text variant="body" tone="graphite" tabular style={styles.scopeText}>
          {summary ? translate('stages.withCube', { count: summary.count }) : ''}
        </Text>
        <RangePicker value={range} onChange={setRange} />
      </View>

      <StageTable
        stages={summary?.stages ?? null}
        focus={focus}
        onFocus={setFocus}
        precision={precision}
      />

      {summary ? (
        <>
          {evolution && drawable ? (
            <StageTrend
              evolution={evolution}
              numbered={complete}
              stage={focus}
              precision={precision}
            />
          ) : null}
          <StageSteps summary={summary} precision={precision} />
          {summary.count >= ENOUGH_TO_SPREAD ? (
            <StageSpreads stages={summary.stages} precision={precision} />
          ) : null}
          <View style={styles.numbers}>
            <Figure label={translate('stages.turns')} value={summary.turns.toFixed(1)} />
            <Figure
              label={translate('stages.turnsPerSecond')}
              value={summary.turnsPerSecond.toFixed(2)}
            />
            <Figure
              label={translate('stages.pauses')}
              value={formatAverage(summary.pauses, precision)}
            />
            <Figure
              label={translate('stages.longestPause')}
              value={summary.longestPause ? stepName(translate, summary.longestPause) : '–'}
            />
          </View>
        </>
      ) : null}

      {summary && slowest.length > 0 ? (
        <SlowestCases cases={slowest} count={solves.length} precision={precision} />
      ) : null}
    </View>
  );
}

/** How many of the last solves are looked at. */
function RangePicker({ value, onChange }: { value: Range; onChange: (range: Range) => void }) {
  const { t: translate } = useTranslation();
  return (
    <View
      style={styles.ranges}
      accessibilityRole="radiogroup"
      accessibilityLabel={translate('stages.range')}
    >
      {RANGES.map((range) => {
        const chosen = range === value;
        return (
          <Pressable
            key={range}
            accessibilityRole="radio"
            accessibilityLabel={
              range === 'all' ? translate('stages.all') : translate('stages.last', { count: range })
            }
            aria-checked={chosen}
            onPress={() => onChange(range)}
            style={(state: PressState) => styles.range(chosen || highlighted(state))}
          >
            <Text
              variant={chosen ? 'bodyStrong' : 'body'}
              tone={chosen ? 'ink' : 'graphite'}
              tabular
            >
              {range === 'all' ? translate('stages.all') : String(range)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View accessible {...labeled} accessibilityLabel={`${label}: ${value}`} style={styles.number}>
      <Text variant="caption" tone="graphite">
        {label}
      </Text>
      <Text
        tabular
        tone={value === '–' ? 'graphite' : 'ink'}
        style={styles.figure(value.length > 7)}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  hero: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    columnGap: theme.space.sm,
    // The same before there is a number to show.
    minHeight: 64,
    marginTop: theme.space.xl,
  },
  // Web can't shrink text to fit: times of ten minutes or more step down.
  heroValue: (long: boolean) => ({ fontSize: long ? 44 : 56, lineHeight: 64, letterSpacing: -2 }),
  scope: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.sm,
  },
  scopeText: { flexShrink: 1 },
  // The last choice's text ends at the page's edge.
  ranges: { flexDirection: 'row', gap: theme.space.xs, marginRight: -theme.space.md },
  range: (filled: boolean) => ({
    height: 44,
    minWidth: 44,
    paddingHorizontal: theme.space.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: filled ? theme.colors.wash : 'transparent',
  }),
  numbers: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: theme.space.lg,
    rowGap: theme.space.md,
    marginTop: 40,
  },
  // Two by two on the narrowest phones, where four don't fit.
  number: { flexBasis: { xs: '45%', sm: 'auto' } },
  figure: (long: boolean) => ({
    fontFamily: theme.fonts.semibold,
    fontSize: long ? 17 : 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  }),
}));
