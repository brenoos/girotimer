import { asc, eq } from 'drizzle-orm';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, useWindowDimensions, View } from 'react-native';
import type Svg from 'react-native-svg';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { formatAverage, formatSolve } from '@/core/format/time';
import { isPuzzleId, scrambleRows } from '@/core/scramble';
import { CARD_HEIGHT, CARD_WIDTH, layoutCard, type CardContent } from '@/core/share/card';
import { shareAverageText, shareSolveText } from '@/core/share/format';
import { solveWords, type SolveDetails } from '@/core/share/solveCard';
import { DNF, solveValue, trimmedIndexes } from '@/core/stats/averages';
import { bestOf, currentOf, measureName, measuresFor } from '@/core/stats/measures';
import { computeSessionStats } from '@/core/stats/session';
import { useActiveSession, useDatabase } from '@/db/DatabaseProvider';
import { useLiveQuery } from '@/db/firstLoad';
import { listedSolve, sessions, solves, type ListedSolve } from '@/db/schema';
import { useNotice } from '@/state/notice';
import { usePreferences } from '@/state/preferences';
import { Button } from '@/ui/components/Button';
import { EmptyState } from '@/ui/components/EmptyState';
import { useOverlayLeave } from '@/ui/components/overlayLeave';
import { Screen } from '@/ui/components/Screen';
import { Segmented } from '@/ui/components/Segmented';
import { Text } from '@/ui/components/Text';
import { FACE_STICKERS } from '@/ui/cube/CubeView';
import { useDocumentTitle } from '@/ui/documentTitle';
import { shareText } from '@/ui/share';
import { canShareImages, IMAGE_DRAWING_WIDTH, shareCard } from '@/ui/share/cardImage';
import { CardDrawing } from '@/ui/share/CardDrawing';
import { useSolveCards } from '@/ui/share/useSolveCards';
import { piecesOf, puzzleFill } from '@/ui/timer/CubePreview';
import {
  cubeFaceColors,
  GOOD,
  palettes,
  puzzleBody,
  puzzleUnknown,
  stickers,
  type Scheme,
} from '@/ui/tokens';
import { useToday } from '@/ui/useToday';

/** Up to this many times are listed on the card; longer averages draw their line. */
const LISTED_TIMES = 12;
const PREVIEW_MAX_WIDTH = 320;
/** With one choice more, the preview gives way to the buttons, as far as it can be read. */
const PREVIEW_MIN_WIDTH = 240;
const BESIDE_PREVIEW = 484;

/** A card, and the text that goes out instead of it. */
type Choice = { kind: string; name: string; content: CardContent; text: string };

/** The cards of a single made with a smart cube; any other has the last one only. */
type Look = SolveDetails['kind'] | 'scramble';

/**
 * Shares a result as a card: one solve with its scramble, an average with its
 * times, or the day's practice. `solve` picks one solve (from its detail);
 * otherwise the cards are the active session's, `kind` first, with `pick`
 * saying whether the averages are the best ones or the current ones.
 */
export default function ShareScreen() {
  const parameters = useLocalSearchParams<{ kind?: string; pick?: string; solve?: string }>();
  const { t: translate } = useTranslation();
  useDocumentTitle(translate('share.title'));
  const leave = useOverlayLeave();
  const { theme } = useUnistyles();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const precision = usePreferences((store) => store.precision);
  const longAverages = usePreferences((store) => store.longAverages);
  const showNotice = useNotice((store) => store.show);
  const today = useToday();

  const database = useDatabase();
  const active = useActiveSession();
  const { data: picked } = useLiveQuery(
    database
      .select(listedSolve)
      .from(solves)
      .where(eq(solves.id, parameters.solve ?? ''))
      .limit(1),
    [parameters.solve],
  );
  const sessionId = parameters.solve ? picked[0]?.sessionId : active.id;
  const { data: all } = useLiveQuery(
    database
      .select(listedSolve)
      .from(solves)
      .where(eq(solves.sessionId, sessionId ?? ''))
      .orderBy(asc(solves.createdAt)),
    [sessionId],
  );
  const { data: owners } = useLiveQuery(
    database
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId ?? ''))
      .limit(1),
    [sessionId],
  );
  const session = owners[0] ?? active;

  const [kind, setKind] = useState(parameters.kind ?? 'single');
  const [scheme, setScheme] = useState<Scheme>(theme.scheme);
  const [failed, setFailed] = useState(false);
  const drawing = useRef<Svg>(null);

  const current = parameters.pick === 'current';
  const pickedId = parameters.solve;
  const stats = useMemo(() => computeSessionStats(all, []), [all]);
  const bestSolve = stats.bestIndex === null ? undefined : all[stats.bestIndex];
  const single = pickedId
    ? all.find((solve) => solve.id === pickedId)
    : current
      ? all[all.length - 1]
      : bestSolve;

  const { known, cards } = useSolveCards(single, precision);
  const [look, setLook] = useState<Look>('turns');

  const choices = useMemo<Choice[]>(() => {
    const puzzle = isPuzzleId(session.puzzle) ? session.puzzle : '333';
    const puzzleLabel = translate(`puzzles.${puzzle}`);
    const list: Choice[] = [];
    const time = (solve: ListedSolve) => formatSolve(solve.timeMs, solve.penalty, precision);

    if (single) {
      const best = all.length > 1 && single.id === bestSolve?.id;
      const fixedRows = puzzle === 'minx';
      list.push({
        kind: 'single',
        name: translate('share.single'),
        text: shareSolveText(single, puzzleLabel, precision),
        content: {
          puzzle: puzzleLabel,
          label: best ? translate('notice.best', { name: 'single' }) : translate('share.single'),
          time: time(single),
          best,
          details: {
            kind: 'scramble',
            rows: scrambleRows(single.scramble, puzzle),
            fixedRows,
            pieces: piecesOf(single.scramble, puzzle),
          },
        },
      });
    }

    for (const measure of measuresFor(puzzle, longAverages)) {
      const name = measureName(measure);
      const best = bestOf(all, measure);
      const value = current ? currentOf(all, measure) : (best?.value ?? null);
      if (value === null || (value === DNF && !current)) continue;
      const start = current ? all.length - measure.size : (best?.start ?? 0);
      const window = all.slice(start, start + measure.size);
      const values = window.map(solveValue);
      const trimmed = measure.kind === 'mean' ? new Set<number>() : trimmedIndexes(values);
      const isBest = value !== DNF && value === best?.value;
      list.push({
        kind: name,
        name,
        text: shareAverageText(window, puzzleLabel, precision, measure.kind),
        content: {
          puzzle: puzzleLabel,
          label: isBest ? translate('notice.best', { name }) : name,
          time: formatAverage(value, precision),
          best: isBest,
          details:
            measure.size <= LISTED_TIMES
              ? {
                  kind: 'times',
                  times: window.map((solve, index) =>
                    trimmed.has(index) ? `(${time(solve)})` : time(solve),
                  ),
                }
              : { kind: 'trend', values },
        },
      });
    }

    const day = all.filter((solve) => solve.createdAt >= today);
    const dayStats = computeSessionStats(day, measuresFor(puzzle, false));
    const dayBest = dayStats.bestIndex === null ? undefined : day[dayStats.bestIndex];
    if (dayBest && day.length > 1) {
      const averages = measuresFor(puzzle, false)
        .map((measure) => ({
          label: translate('notice.best', { name: measureName(measure) }),
          value: dayStats.bestAverages[measureName(measure)]?.value ?? null,
        }))
        .filter((average) => average.value !== null && average.value !== DNF)
        .slice(0, 2);
      const label = translate('share.dayBest', { count: day.length });
      list.push({
        kind: 'day',
        name: translate('times.today'),
        text: [
          `${label}: ${time(dayBest)} (${puzzleLabel})`,
          `${translate('stats.mean')}: ${formatAverage(dayStats.mean, precision)}`,
          ...averages.map(
            (average) => `${average.label}: ${formatAverage(average.value, precision)}`,
          ),
        ].join('\n'),
        content: {
          puzzle: puzzleLabel,
          label,
          time: time(dayBest),
          best: true,
          details: {
            kind: 'numbers',
            numbers: [
              { label: translate('stats.mean'), value: formatAverage(dayStats.mean, precision) },
              ...averages.map((average) => ({
                label: average.label,
                value: formatAverage(average.value, precision),
              })),
            ],
          },
        },
      });
    }
    return list;
  }, [all, session.puzzle, single, bestSolve, current, longAverages, precision, today, translate]);

  // A row holds five: the single, the headline, ao12, ao100 and the day.
  const offered = choices.filter(
    (choice, index) =>
      choice.kind === kind ||
      choice.kind === 'single' ||
      choice.kind === 'day' ||
      index === 1 ||
      choice.kind === 'ao12' ||
      choice.kind === 'ao100',
  );
  const choice = offered.find((candidate) => candidate.kind === kind) ?? offered[0];
  const looks = choice?.kind === 'single' ? cards : null;
  const content = useMemo<CardContent | undefined>(
    () =>
      choice && looks && look !== 'scramble'
        ? { ...choice.content, details: looks[look] }
        : choice?.content,
    [choice, looks, look],
  );
  const label = content
    ? [
        `${content.label} ${content.time}, ${content.puzzle}`,
        ...(content.details.kind === 'turns' || content.details.kind === 'cube'
          ? [solveWords(content.details)]
          : []),
      ].join('. ')
    : '';
  const shapes = useMemo(() => {
    if (!content) return [];
    const palette = palettes[scheme];
    return layoutCard(content, {
      paper: palette.paper,
      ink: palette.ink,
      graphite: palette.graphite,
      quiet: palette.markQuiet,
      // The mark is always its own blue.
      hands: stickers[scheme].blue.fill,
      trendLine: stickers[scheme].blue.line,
      goodText: stickers[scheme][GOOD].text,
      goodLine: stickers[scheme][GOOD].line,
      body: puzzleBody,
      puzzleFill,
      faceFill: (face) => (face ? cubeFaceColors[FACE_STICKERS[face]] : puzzleUnknown),
    });
  }, [content, scheme]);

  const close = () => leave(() => (router.canGoBack() ? router.back() : router.replace('/stats')));

  const shareImage = async () => {
    setFailed(false);
    try {
      const result = await shareCard(drawing.current, shapes, `giro-${choice?.kind ?? 'card'}.png`);
      if (result === 'saved') showNotice('done', translate('share.saved'));
    } catch (error) {
      console.warn('Sharing the card failed:', error);
      setFailed(true);
    }
  };
  const shareAsText = async () => {
    if (!choice) return;
    setFailed(false);
    try {
      const result = await shareText(choice.text);
      if (result === 'copied') {
        showNotice(
          'done',
          translate(choice.kind === 'single' ? 'share.singleCopied' : 'notice.copied'),
        );
      }
    } catch (error) {
      console.warn('Sharing the text failed:', error);
      setFailed(true);
    }
  };

  const roomWidth = ((windowHeight - BESIDE_PREVIEW) * CARD_WIDTH) / CARD_HEIGHT;
  const previewWidth = Math.min(
    looks ? Math.max(PREVIEW_MIN_WIDTH, roomWidth) : PREVIEW_MAX_WIDTH,
    PREVIEW_MAX_WIDTH,
    windowWidth - 2 * theme.space.xl,
  );

  return (
    <Screen
      title={translate('share.title')}
      action={<Button label={translate('common.done')} onPress={close} />}
      sheet
    >
      {!known && choice?.kind === 'single' ? null : !choice ? (
        <EmptyState title={translate('stats.emptyTitle')} body={translate('stats.emptyBody')} />
      ) : (
        <>
          <View style={styles.preview(previewWidth)}>
            {IMAGE_DRAWING_WIDTH ? (
              <View
                style={styles.imageDrawing}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                pointerEvents="none"
              >
                <CardDrawing ref={drawing} shapes={shapes} width={IMAGE_DRAWING_WIDTH} label="" />
              </View>
            ) : null}
            <CardDrawing shapes={shapes} width={previewWidth - 2} label={label} />
          </View>
          {offered.length > 1 ? (
            <Segmented
              title={translate('share.what')}
              hideTitle
              segments={offered.map(({ kind: value, name }) => ({ value, label: name }))}
              value={choice.kind}
              onChange={setKind}
            />
          ) : null}
          {looks ? (
            <Segmented<Look>
              title={translate('share.look')}
              hideTitle
              segments={[
                { value: 'turns', label: translate('share.turns') },
                { value: 'cube', label: translate('share.cube') },
                { value: 'scramble', label: translate('share.scramble') },
              ]}
              value={look}
              onChange={setLook}
            />
          ) : null}
          <Segmented<Scheme>
            title={translate('share.background')}
            hideTitle
            segments={[
              { value: 'light', label: translate('settings.themeLight') },
              { value: 'dark', label: translate('settings.themeDark') },
            ]}
            value={scheme}
            onChange={setScheme}
          />
          <View style={styles.actions}>
            <Button
              label={translate(canShareImages ? 'share.image' : 'share.saveImage')}
              kind="primary"
              onPress={() => void shareImage()}
            />
            <Button
              label={translate(Platform.OS === 'web' ? 'share.copyText' : 'share.text')}
              onPress={() => void shareAsText()}
            />
          </View>
          {failed ? (
            <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
              {translate('share.failed')}
            </Text>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create((theme) => ({
  // The card's own paper may be the page's: an edge keeps them apart.
  preview: (width: number) => ({
    alignSelf: 'center',
    width,
    height: ((width - 2) * CARD_HEIGHT) / CARD_WIDTH + 2,
    marginBottom: theme.space.xxl,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.rule,
    overflow: 'hidden',
  }),
  imageDrawing: { position: 'absolute', top: 0, left: 0, opacity: 0 },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.space.sm,
    marginBottom: theme.space.sm,
  },
}));
