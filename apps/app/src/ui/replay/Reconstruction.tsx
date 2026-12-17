import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { movesOf, rateOf, reconstructionText } from '@/core/replay/reconstruction';
import { isSkipped, type Replay, type ReplayStep } from '@/core/replay/timeline';
import { useNotice } from '@/state/notice';

import { Button } from '../components/Button';
import { Text } from '../components/Text';
import { CaseDiagram } from '../cube/CaseDiagram';
import { FACE_STICKERS } from '../cube/CubeView';
import { highlighted, type PressState } from '../press';
import { shareText } from '../share';
import { useStepName } from './useStepName';

/** Space between one turn and the next, wide enough to tell them apart. */
const BETWEEN = '  ';
const DIAGRAM_SIZE = 40;

/**
 * What was done in each step, as the hands did it. Pressing a step moves the
 * replay to it. A solve without steps has its turns in one piece.
 */
export function Reconstruction({
  replay,
  title,
  scramble,
  onJump,
}: {
  replay: Replay;
  /** The first line of the text that is copied: the time and the puzzle. */
  title: string;
  scramble: string;
  onJump: (step: ReplayStep) => void;
}) {
  const { t: translate } = useTranslation();
  const { nameOf, skippedWord } = useStepName();
  const showNotice = useNotice((store) => store.show);
  const [failed, setFailed] = useState(false);

  const speedText = (turns: number, ms: number) => {
    const counted = translate('replay.turnCount', { count: turns });
    const rate = rateOf(turns, ms);
    return rate === null
      ? counted
      : translate('replay.turnRate', { turns: counted, rate: rate.toFixed(1) });
  };
  const isLastLayer = ({ id }: ReplayStep) => id === 'oll' || id === 'pll';
  const noteOf = (step: ReplayStep) =>
    translate('replay.note', {
      name: (isLastLayer(step) && step.case) || nameOf(step.id),
      detail: isSkipped(step) ? skippedWord(step.id) : speedText(step.turns, step.execution),
    });
  const held = replay.cross ? translate(`replay.bottom.${FACE_STICKERS[replay.cross]}`) : '';

  const copy = async () => {
    setFailed(false);
    try {
      const text = reconstructionText(replay, { title, scramble, held, noteOf });
      if ((await shareText(text)) === 'copied') showNotice('done', translate('notice.copied'));
    } catch (error) {
      console.warn('Copying the reconstruction failed:', error);
      setFailed(true);
    }
  };

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <View style={styles.texts}>
          <Text variant="bodyStrong" accessibilityRole="header">
            {translate('replay.reconstruction')}
          </Text>
          <Text variant="caption" tone="graphite">
            {replay.cross ? translate('replay.held', { held }) : translate('replay.upright')}
          </Text>
        </View>
        <View style={styles.copy}>
          <Button
            label={translate(Platform.OS === 'web' ? 'replay.copy' : 'replay.shareText')}
            onPress={() => void copy()}
          />
        </View>
      </View>
      {failed ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {translate(Platform.OS === 'web' ? 'replay.failed' : 'share.failed')}
        </Text>
      ) : null}
      {replay.steps.map((step, index) => {
        const note = noteOf(step);
        const turns = movesOf(replay, step);
        return (
          <Pressable
            key={step.id}
            accessibilityRole="button"
            accessibilityLabel={[note, turns.join(' ')].filter(Boolean).join(': ')}
            onPress={() => onJump(step)}
            style={(state: PressState) => styles.row(index === 0, highlighted(state))}
          >
            {isLastLayer(step) && step.case ? (
              <CaseDiagram name={step.case} size={DIAGRAM_SIZE} />
            ) : null}
            <View style={styles.texts}>
              {turns.length > 0 ? (
                <Text variant="bodyStrong" style={styles.turns}>
                  {turns.join(BETWEEN)}
                </Text>
              ) : null}
              <Text variant="caption" tone="graphite">
                {note}
              </Text>
            </View>
          </Pressable>
        );
      })}
      {replay.steps.length === 0 ? (
        <View style={styles.whole}>
          <Text variant="bodyStrong" style={styles.turns}>
            {movesOf(replay, { from: 0, to: replay.moves.length }).join(BETWEEN)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { marginTop: 40 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.space.sm,
    marginBottom: theme.space.sm,
  },
  // The button is taller than the title it goes with.
  copy: { marginTop: -10, marginRight: -theme.space.sm },
  row: (first: boolean, pressed: boolean) => ({
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.md,
    minHeight: 64,
    paddingVertical: theme.space.sm,
    borderTopWidth: first ? 0 : 1,
    borderTopColor: theme.colors.rule,
    backgroundColor: pressed ? theme.colors.wash : 'transparent',
  }),
  texts: { flex: 1, minWidth: 0 },
  turns: { letterSpacing: 0.2 },
  whole: { paddingVertical: theme.space.sm },
}));
