import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { DrillKind } from '@/core/drills/types';
import { formatAverage, formatDuration } from '@/core/format/time';
import { usePreferences } from '@/state/preferences';

import { Text } from '../components/Text';
import { labeled } from '../labeled';
import { Moves } from './CaseView';
import { CasePicture } from './CasePicture';
import { Pill } from './Pill';
import { ShortestCross, useShortest } from './ShortestCross';
import type { Outcome } from './useRun';

const LINE_GAP = 2;
/** Each label's room, however small its part is. */
const LABEL_ROOM = 92;
/** A cross's cube, and what is around it. */
const LARGEST_CROSS = 200;
const SMALLEST_CROSS = 96;
const AROUND_CROSS = 434;

/** What came of a try followed by the cube. */
export function CubeResult({
  kind,
  outcome,
  last,
  stage,
  height,
  onRepeat,
}: {
  kind: DrillKind;
  outcome: Outcome;
  /** Nothing comes after it. */
  last: boolean;
  stage: boolean;
  /** Of the whole page. */
  height: number;
  onRepeat: () => void;
}) {
  return (
    <ScrollView
      style={styles.frame(stage)}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {kind === 'cross' ? (
        <CrossResult outcome={outcome} height={height} stage={stage} onRepeat={onRepeat} />
      ) : (
        <CaseResult outcome={outcome} last={last} onRepeat={onRepeat} />
      )}
    </ScrollView>
  );
}

function CaseResult({
  outcome,
  last,
  onRepeat,
}: {
  outcome: Outcome;
  last: boolean;
  onRepeat: () => void;
}) {
  const { t: translate } = useTranslation();
  const precision = usePreferences((store) => store.precision);
  const [width, setWidth] = useState(0);
  const { timeMs, recognitionMs, best } = outcome;
  const looking = recognitionMs ?? 0;
  const line = timeMs > 0 ? (looking / timeMs) * (width - LINE_GAP) : 0;
  const recognition = formatDuration(looking, precision);
  const execution = formatDuration(Math.max(0, timeMs - looking), precision);
  const labelAt = Math.max(Math.min(line + LINE_GAP, width - LABEL_ROOM), LABEL_ROOM);
  const about = useAbout(outcome);

  return (
    <>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={translate('training.split', { recognition, execution })}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        <View style={styles.bar}>
          <View style={styles.looking(width > 0 ? line : 0)} />
          <View style={styles.turning} />
        </View>
        <View style={styles.labels}>
          <View>
            <Text variant="caption" tone="graphite">
              {translate('training.figures.recognize')}
            </Text>
            <Text variant="bodyStrong" tabular>
              {recognition}
            </Text>
          </View>
          <View style={styles.turningLabel(width > 0 ? labelAt : 0)}>
            <Text variant="caption" tone="graphite">
              {translate('training.figures.execute')}
            </Text>
            <Text variant="bodyStrong" tabular>
              {execution}
            </Text>
          </View>
        </View>
      </View>
      <View style={styles.about}>
        {outcome.case ? <CasePicture name={outcome.case} size={64} pairSize={72} /> : null}
        <View style={styles.aboutText}>
          {outcome.case ? <Text variant="bodyStrong">{outcome.case}</Text> : null}
          <Text
            variant={outcome.case ? 'caption' : 'body'}
            tone="graphite"
            tabular
            style={styles.alignedText(outcome.case !== null)}
          >
            {best ? `${translate(about.bestOf)} ${about.mean}`.trim() : about.mean}
          </Text>
        </View>
      </View>
      <View style={styles.next}>
        <Text tone="graphite" style={styles.hint}>
          {translate(last ? 'training.turnToSee' : 'training.turnForNext')}
        </Text>
        <Pill label={translate('training.repeatThis')} kind="quiet" onPress={onRepeat} />
      </View>
    </>
  );
}

/** What to say about a time: what it's the best of, and how it stands. */
function useAbout({ mean, case: name }: Outcome) {
  const { t: translate } = useTranslation();
  const precision = usePreferences((store) => store.precision);
  return {
    bestOf: name ? 'training.bestOfCase' : 'training.bestOfAll',
    mean:
      mean === null
        ? translate('training.firstTime')
        : translate('training.meanIs', { mean: formatAverage(mean, precision) }),
  };
}

function CrossResult({
  outcome,
  height,
  stage,
  onRepeat,
}: {
  outcome: Outcome;
  height: number;
  stage: boolean;
  onRepeat: () => void;
}) {
  const { t: translate } = useTranslation();
  const moves = useShortest(outcome);
  const [showing, setShowing] = useState(0);
  const size = Math.max(
    SMALLEST_CROSS,
    Math.min(LARGEST_CROSS, height - AROUND_CROSS - (stage ? 60 : 0)),
  );
  const { turns, shortest } = outcome;
  return (
    <View style={styles.cross}>
      <View style={styles.crossFigures}>
        {turns === null ? null : (
          <CrossFigure value={turns} label={translate('training.yourTurns', { count: turns })} />
        )}
        {shortest === null ? null : (
          <CrossFigure value={shortest} label={translate('training.shortestTurns')} />
        )}
      </View>
      <ShortestCross
        key={outcome.key}
        outcome={outcome}
        moves={moves}
        showing={showing}
        size={size}
      />
      <Moves moves={moves} centered />
      <View style={styles.crossActions}>
        <Pill
          label={translate('training.seeOnCube')}
          kind="quiet"
          onPress={() => setShowing(showing + 1)}
        />
        <Pill label={translate('training.repeat')} kind="quiet" onPress={onRepeat} />
      </View>
      <Text tone="graphite" style={styles.hint}>
        {translate('training.turnForNextCross')}
      </Text>
    </View>
  );
}

function CrossFigure({ value, label }: { value: number; label: string }) {
  return (
    <View
      style={styles.crossFigure}
      accessible
      {...labeled}
      accessibilityLabel={`${value} ${label}`}
    >
      <Text variant="statistic" tabular>
        {value}
      </Text>
      <Text variant="caption" tone="graphite">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // It begins in the room above, right under the number.
  frame: (stage: boolean) => ({
    flex: 1,
    width: '100%',
    maxWidth: stage ? 504 : undefined,
    alignSelf: 'center',
    marginTop: stage ? 0 : -52,
  }),
  content: { paddingTop: 16, paddingBottom: theme.space.lg },
  bar: { flexDirection: 'row', alignItems: 'center', height: 12, gap: LINE_GAP },
  looking: (width: number) => ({
    width,
    height: 2,
    borderRadius: 1,
    backgroundColor: theme.colors.graphite,
  }),
  turning: { flex: 1, height: 12, borderRadius: 3, backgroundColor: theme.colors.ink },
  labels: { height: 42, marginTop: theme.space.sm },
  turningLabel: (left: number) => ({ position: 'absolute', left, top: 0 }),
  about: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.lg,
    minHeight: 64,
    marginTop: 40,
  },
  aboutText: { flex: 1 },
  alignedText: (beside: boolean) => ({ textAlign: beside ? 'left' : 'center' }),
  next: { alignItems: 'center', gap: 20, marginTop: 36 },
  hint: { textAlign: 'center' },
  cross: { alignItems: 'center' },
  crossFigures: { flexDirection: 'row', gap: 40, marginBottom: theme.space.xl },
  crossFigure: { alignItems: 'center' },
  crossActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: theme.space.sm,
    marginTop: theme.space.lg,
    marginBottom: 28,
  },
}));
