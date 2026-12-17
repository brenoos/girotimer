import { inArray } from 'drizzle-orm';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { Case } from '@/core/cube/cases';
import { readMovesJson } from '@/core/cube/moves';
import { parseMoves, type Move } from '@/core/cube/state';
import { algorithmsOf, usualAlgorithm } from '@/core/drills/algorithm';
import { statisticsOf, type Statistics } from '@/core/drills/records';
import { formatAverage, formatDuration, formatMean, type Precision } from '@/core/format/time';
import { useDatabase } from '@/db/DatabaseProvider';
import { readRows } from '@/db/readRows';
import { solves } from '@/db/schema';
import { usePreferences } from '@/state/preferences';

import { Button } from '../components/Button';
import { useOverlayLeave } from '../components/overlayLeave';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { labeled } from '../labeled';
import { useDocumentTitle } from '../documentTitle';
import { CasePicture } from './CasePicture';
import { Pill } from './Pill';
import { BackLink, TrainStage } from './TrainHome';
import { useTries } from './useTries';

const BAR_WIDTH = 24;
const BAR_GAP = 4;
const BAR_HEIGHT = 92;

/**
 * One case, in a sheet (the phone, and the web below the desk): how long it takes, each
 * time, what the person does and the way to train it. On the desk it's `CaseStage`.
 */
export function CaseView({ item }: { item: Case }) {
  const { name, kind } = item;
  const { t: translate } = useTranslation();
  useDocumentTitle(name);
  const leave = useOverlayLeave();
  const close = () =>
    leave(() => (router.canGoBack() ? router.back() : router.replace('/practice')));

  return (
    <Screen title={name} action={<Button label={translate('common.done')} onPress={close} />} sheet>
      <CaseDetails item={item} />
      <View style={styles.rest} />
      <View style={styles.train}>
        <Pill
          label={translate('training.trainThis')}
          kind="wide"
          onPress={() => router.push({ pathname: '/drill', params: { kind, case: name } })}
        />
      </View>
    </Screen>
  );
}

/**
 * One case in the middle of the desk, the list it came from a step back: the way to
 * train it is in the column on the right (`CaseChoosing`).
 */
export function CaseStage({ item }: { item: Case }) {
  const { t: translate } = useTranslation();
  return (
    <TrainStage
      title={item.name}
      back={
        <BackLink
          label={translate('tabs.train')}
          spoken={translate('training.backToList')}
          onPress={() => router.navigate('/practice')}
        />
      }
    >
      <CaseDetails item={item} />
    </TrainStage>
  );
}

/** What is known of a case: its picture, figures and times, and the turns for it. */
function CaseDetails({ item }: { item: Case }) {
  const { name, kind } = item;
  const { t: translate } = useTranslation();
  const precision = usePreferences((store) => store.precision);
  const { tries, known, complete, solvesWith } = useTries([kind]);
  const statistics = useMemo(
    () => statisticsOf(tries.filter((one) => one.case === name)),
    [tries, name],
  );
  const own = useOwnAlgorithm(name, complete ? solvesWith(name) : null);
  return (
    <>
      <View style={styles.picture}>
        <CasePicture name={name} size={168} pairSize={200} />
      </View>
      {known && statistics ? <Figures statistics={statistics} precision={precision} /> : null}
      {known && statistics ? <Times statistics={statistics} precision={precision} /> : null}
      {own === undefined ? null : (
        <View style={styles.section(statistics !== null)}>
          <Text variant="bodyStrong" accessibilityRole="header">
            {translate(own ? 'training.ownAlgorithm' : 'training.algorithm')}
          </Text>
          <Moves moves={own ?? item.algorithm} />
        </View>
      )}
    </>
  );
}

/** Turns with room between them; they go on to the next line whole. */
export function Moves({ moves, centered = false }: { moves: readonly Move[]; centered?: boolean }) {
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={moves.join(' ')}
      style={styles.moves(centered)}
    >
      {moves.map((move, index) => (
        <Text key={index} style={styles.move}>
          {move}
        </Text>
      ))}
    </View>
  );
}

function Figures({ statistics, precision }: { statistics: Statistics; precision: Precision }) {
  const { t: translate } = useTranslation();
  const { mean, best, recognition, execution } = statistics;
  const figures = [
    { label: 'mean', value: formatMean(mean, statistics.count, precision) },
    { label: 'best', value: formatDuration(best, precision) },
    ...(recognition === null
      ? []
      : [{ label: 'recognize', value: formatAverage(recognition, precision) }]),
    ...(execution === null
      ? []
      : [{ label: 'execute', value: formatAverage(execution, precision) }]),
  ];
  return (
    <View style={styles.figures(figures.length > 2)}>
      {figures.map(({ label, value }) => (
        <View
          key={label}
          style={styles.figureRoom(figures.length > 2)}
          accessible
          {...labeled}
          accessibilityLabel={`${translate(`training.figures.${label}`)}: ${value}`}
        >
          <Text variant="caption" tone="graphite">
            {translate(`training.figures.${label}`)}
          </Text>
          <Text
            tabular
            tone={label === 'best' ? 'good' : 'ink'}
            style={styles.figure(value.length > 5)}
          >
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** A bar for each of the last times, as many as fit; the best wears the session's color. */
function Times({ statistics, precision }: { statistics: Statistics; precision: Precision }) {
  const { t: translate } = useTranslation();
  const [width, setWidth] = useState(0);
  const room = Math.max(1, Math.floor((width + BAR_GAP) / (BAR_WIDTH + BAR_GAP)));
  const times = statistics.times.slice(-room);
  const longest = Math.max(...times);
  return (
    <View style={styles.section(true)}>
      <Text variant="bodyStrong" accessibilityRole="header">
        {translate('training.eachTime')}
      </Text>
      <View
        style={styles.bars}
        accessible
        accessibilityRole="image"
        accessibilityLabel={translate('training.timesList', {
          times: times.map((time) => formatDuration(time, precision)).join(', '),
        })}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {width > 0
          ? times.map((time, index) => (
              <View
                key={index}
                style={styles.bar(
                  longest > 0 ? (time / longest) * BAR_HEIGHT : 0,
                  time === statistics.best,
                )}
              />
            ))
          : null}
      </View>
    </View>
  );
}

/** How many of the last solves with the case are looked at. */
const LOOKED_AT = 24;

/**
 * What the person usually does on a case, by their last solves with it: null when
 * there are none, undefined until it's known.
 */
function useOwnAlgorithm(name: string, ids: readonly string[] | null) {
  const database = useDatabase();
  const key = ids === null ? null : ids.slice(0, LOOKED_AT).join();
  const [found, setFound] = useState<{ key: string; moves: readonly Move[] | null }>();
  useEffect(() => {
    if (key === null) return;
    let active = true;
    const read = async () => {
      const wanted = key === '' ? [] : key.split(',');
      const rows =
        wanted.length === 0
          ? []
          : await readRows(
              database
                .select({ id: solves.id, scramble: solves.scramble, movesJson: solves.movesJson })
                .from(solves)
                .where(inArray(solves.id, wanted)),
            );
      const algorithms: Move[][] = [];
      for (const id of wanted) {
        const row = rows.find((each) => each.id === id);
        const solve = row && readMovesJson(row.movesJson, row.scramble);
        const scramble = row && parseMoves(row.scramble);
        if (solve && scramble) algorithms.push(...algorithmsOf(solve, scramble, name));
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      if (active) setFound({ key, moves: usualAlgorithm(algorithms) });
    };
    read().catch((error: unknown) => {
      console.warn('Reading the turns failed:', error);
      if (active) setFound({ key, moves: null });
    });
    return () => {
      active = false;
    };
  }, [database, name, key]);
  return found?.key === key ? found?.moves : undefined;
}

const styles = StyleSheet.create((theme) => ({
  picture: {
    alignItems: 'center',
    // The header has a margin of its own.
    marginTop: theme.space.sm,
    marginBottom: theme.space.xxl,
  },
  figures: (spread: boolean) => ({
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: spread ? 'space-between' : 'flex-start',
    columnGap: spread ? theme.space.md : theme.space.xxxl,
    rowGap: theme.space.md,
  }),
  // Two by two on the narrowest phones, where four don't fit.
  figureRoom: (four: boolean) => ({ flexBasis: { xs: four ? '42%' : 'auto', sm: 'auto' } }),
  figure: (long: boolean) => ({
    fontFamily: theme.fonts.semibold,
    fontSize: long ? 20 : 28,
    lineHeight: 34,
    letterSpacing: -0.6,
  }),
  section: (apart: boolean) => ({ marginTop: apart ? theme.space.xxl : 0 }),
  bars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: BAR_GAP,
    height: 96,
    marginTop: theme.space.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.rule,
    overflow: 'hidden',
  },
  bar: (height: number, best: boolean) => ({
    width: BAR_WIDTH,
    height,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    backgroundColor: best ? theme.good.line : theme.colors.ink,
  }),
  moves: (centered: boolean) => ({
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: centered ? 'center' : 'flex-start',
    columnGap: theme.space.md,
    marginTop: centered ? 0 : theme.space.xs,
  }),
  move: { fontFamily: theme.fonts.semibold, fontSize: 22, lineHeight: 34 },
  rest: { flexGrow: 1, minHeight: theme.space.xxl },
  train: { marginBottom: theme.space.sm },
}));
