import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { stageOf, type Stage, type StepId } from '@/core/cube/types';
import { formatDuration, type Precision } from '@/core/format/time';
import { differenceText, PARTS, sharesOf, timeOf, type Part } from '@/core/replay/compare';
import type { Playback } from '@/core/replay/playback';
import { stepAt, type Replay, type ReplayStep } from '@/core/replay/timeline';

import { Text } from '../components/Text';
import { highlighted, type PressState } from '../press';
import { usePlaybackState } from './usePlayback';
import { isPair, useStepName } from './useStepName';

/** A digit of a big time, and of the others. */
const BIG_DIGIT = 13;
const DIGIT = 10;
/** Times longer than these, "59.40" or "9.876", are written smaller. */
const BIG_LENGTH = 6;

/**
 * Each stage of the solve, and the pairs of the first two layers: its time,
 * its share and how far it was from the session's average. Pressing one moves
 * the replay to it.
 */
export function StageTable({
  replay,
  playback,
  averages,
  best,
  precision,
  onJump,
}: {
  replay: Replay;
  playback: Playback;
  /** Null until they're known. */
  averages: Record<Part, number | null> | null;
  best: readonly Stage[];
  precision: Precision;
  onJump: (step: ReplayStep) => void;
}) {
  const { t: translate } = useTranslation();
  const { nameOf, skippedWord } = useStepName();
  const current = usePlaybackState<StepId | ''>(
    playback,
    ({ position }) => stepAt(replay, position.made)?.id ?? '',
  );

  const shares = sharesOf(replay.steps);
  const rows = PARTS.map((part) => {
    const time = timeOf(replay.steps, part);
    const share = isPair(part) ? null : shares[part as Stage];
    return {
      part,
      time,
      text: time === null ? skippedWord(part) : formatDuration(time, precision),
      share: share === null ? '' : `${share}%`,
      difference:
        time === null || averages === null ? '' : differenceText(time, averages[part], precision),
      step: replay.steps.find(({ id }) => id === part || stageOf(id) === part)!,
    };
  });
  const times = rows.filter(({ time }) => time !== null).map(({ text }) => text.length);
  const longest = Math.max(0, ...times);
  const big = longest <= BIG_LENGTH;
  const differences = Math.max(0, ...rows.map(({ difference }) => difference.length));
  const timeWidth = Math.max(64, longest * (big ? BIG_DIGIT : DIGIT) + 4);
  const differenceWidth = Math.max(72, differences * DIGIT);
  // What the figures take from the names, the space between columns gives back.
  const shareWidth = big ? 56 : 44;

  return (
    <View style={styles.table}>
      <View style={styles.header}>
        <Text variant="bodyStrong" accessibilityRole="header" style={styles.title}>
          {translate('replay.stages')}
        </Text>
        <Text variant="caption" tone="graphite" style={styles.cell(timeWidth)}>
          {translate('replay.time')}
        </Text>
        <Text variant="caption" tone="graphite" style={styles.cell(shareWidth)}>
          {translate('replay.share')}
        </Text>
        <Text variant="caption" tone="graphite" style={styles.cell(differenceWidth)}>
          {translate('replay.fromAverage')}
        </Text>
      </View>
      {rows.map(({ part, time, text, share, difference, step }) => {
        const small = isPair(part);
        const isBest = best.includes(part as Stage);
        const here = current === part || (current !== '' && stageOf(current) === part);
        return (
          <Pressable
            key={part}
            accessibilityRole="button"
            accessibilityLabel={[
              nameOf(part),
              text,
              isBest ? translate('replay.best') : '',
              share ? translate('replay.shareOf', { share }) : '',
              /\d/.test(difference) ? translate('replay.differenceFrom', { difference }) : '',
            ]
              .filter(Boolean)
              .join(', ')}
            onPress={() => onJump(step)}
            style={(state: PressState) => styles.row(small, highlighted(state))}
          >
            <Text
              variant={here ? 'bodyStrong' : 'body'}
              tone={small ? 'graphite' : 'ink'}
              numberOfLines={1}
              style={styles.name(small)}
            >
              {nameOf(part)}
            </Text>
            {time === null ? (
              <Text tone="graphite" numberOfLines={1} style={styles.cell(timeWidth)}>
                {text}
              </Text>
            ) : (
              <Text
                tabular
                tone={isBest ? 'good' : 'ink'}
                numberOfLines={1}
                style={styles.time(timeWidth, big && !small)}
              >
                {text}
              </Text>
            )}
            <Text tone="graphite" tabular numberOfLines={1} style={styles.cell(shareWidth)}>
              {share}
            </Text>
            <Text tone="graphite" tabular numberOfLines={1} style={styles.cell(differenceWidth)}>
              {difference}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  table: { marginTop: 40 },
  header: { flexDirection: 'row', alignItems: 'flex-end', paddingBottom: theme.space.sm },
  title: { flex: 1 },
  row: (small: boolean, pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: small ? 44 : 52,
    borderTopWidth: small ? 0 : 1,
    borderTopColor: theme.colors.rule,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  name: (small: boolean) => ({ flex: 1, paddingLeft: small ? theme.space.lg : 0 }),
  time: (width: number, big: boolean) => ({
    width,
    textAlign: 'right',
    fontFamily: theme.fonts.semibold,
    fontSize: big ? 22 : 16,
    lineHeight: 28,
    letterSpacing: big ? -0.4 : 0,
  }),
  cell: (width: number) => ({ width, textAlign: 'right' }),
}));
