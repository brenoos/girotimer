import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { StyleSheet, withUnistyles } from 'react-native-unistyles';

import { trueFace } from '@/core/cube/moves';
import { FACES, type Face } from '@/core/cube/state';
import type { Stage } from '@/core/cube/types';
import { formatDuration, type Precision } from '@/core/format/time';
import { nextSpeed, type Playback } from '@/core/replay/playback';
import { turnsBetween, type Replay } from '@/core/replay/timeline';

import { Button } from '../components/Button';
import { Text } from '../components/Text';
import { CubeView, type CubePaint } from '../cube/CubeView';
import { useCubeMotion } from '../cube/useCubeMotion';
import { highlighted, type PressState } from '../press';
import { TimerDigits } from '../timer/TimerDigits';
import { Ribbon } from './Ribbon';
import { Scrubber } from './Scrubber';
import { usePlaybackState } from './usePlayback';

const CUBE_SIZE = 260;
/** A turn on the screen, at the speed it was made. */
const TURN_MS = 110;

const ThemedDigits = withUnistyles(TimerDigits, (theme) => ({ colors: [theme.colors.ink] }));

/** The cube, the turns, the solve's bar and the buttons. */
export function Player({
  replay,
  playback,
  best,
  precision,
}: {
  replay: Replay;
  playback: Playback;
  best: readonly Stage[];
  precision: Precision;
}) {
  return (
    <>
      <ReplayCube replay={replay} playback={playback} />
      <Ribbon replay={replay} playback={playback} />
      <Scrubber replay={replay} playback={playback} best={best} precision={precision} />
      <Controls replay={replay} playback={playback} precision={precision} />
    </>
  );
}

/** The cube as it is held, turning with the replay. */
function ReplayCube({ replay, playback }: { replay: Replay; playback: Playback }) {
  const { cross } = replay;
  const speed = usePlaybackState(playback, (state) => state.speed);
  const motion = useCubeMotion(replay.stateAt(0), TURN_MS / speed);
  const { turn, show } = motion;
  useEffect(() => {
    let shown = 0;
    const follow = () => {
      const { position, playing } = playback.getState();
      if (position.made === shown) return;
      const turns = turnsBetween(shown, position.made, playing);
      shown = position.made;
      if (turns === null) show(replay.stateAt(shown));
      else for (const index of turns) turn(replay.moves[index]!);
    };
    show(replay.stateAt(0));
    follow();
    return playback.subscribe(follow);
  }, [replay, playback, turn, show]);

  const paint = useMemo<CubePaint | undefined>(() => {
    if (cross === null) return undefined;
    return Object.fromEntries(FACES.map((face) => [face, trueFace(face, cross)])) as Record<
      Face,
      Face
    >;
  }, [cross]);

  return (
    <View style={styles.cube}>
      <CubeView motion={motion} size={CUBE_SIZE} paint={paint} scrolls />
    </View>
  );
}

function Controls({
  replay,
  playback,
  precision,
}: {
  replay: Replay;
  playback: Playback;
  precision: Precision;
}) {
  const { t: translate } = useTranslation();
  const playing = usePlaybackState(playback, (state) => state.playing);
  const speed = usePlaybackState(playback, (state) => state.speed);
  // With a point, as every number of the app.
  const speedText = `${speed}×`;
  const longest = formatDuration(replay.duration, precision).length;

  return (
    <View style={styles.controls}>
      <View style={styles.play}>
        <Button
          label={translate(playing ? 'replay.pause' : 'replay.play')}
          kind="primary"
          onPress={playing ? playback.pause : playback.play}
        />
      </View>
      <Clock playback={playback} precision={precision} longest={longest} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${translate('replay.speed')}, ${speedText}`}
        onPress={() => playback.setSpeed(nextSpeed(speed))}
        hitSlop={6}
        style={(state: PressState) => styles.speed(highlighted(state))}
      >
        <Text variant="bodyStrong" tabular>
          {speedText}
        </Text>
      </Pressable>
    </View>
  );
}

/** The moment being shown, written every frame without React. */
function Clock({
  playback,
  precision,
  longest,
}: {
  playback: Playback;
  precision: Precision;
  longest: number;
}) {
  const { t: translate } = useTranslation();
  const still = formatDuration(0, precision);
  const text = useSharedValue(still);
  const level = useSharedValue(0);
  useEffect(
    () => playback.follow((moment) => text.set(formatDuration(moment, precision))),
    [playback, precision, text],
  );
  return (
    <ThemedDigits
      text={text}
      initialText={still}
      level={level}
      style={styles.clock(longest)}
      accessibilityLabel={translate('replay.time')}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  cube: { alignSelf: 'center', width: CUBE_SIZE, height: CUBE_SIZE },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    // Apart from the stage bar over it: the buttons aren't part of the bar.
    marginTop: theme.space.xl,
  },
  // The same width for both words, so the clock stays where it is.
  play: { minWidth: 116 },
  clock: (longest: number) => ({
    width: longest * 14 + 8,
    padding: 0,
    fontFamily: theme.fonts.semibold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  }),
  speed: (pressed: boolean) => ({
    minHeight: 44,
    minWidth: 64,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space.sm,
    borderRadius: theme.radius.pill,
    backgroundColor: pressed ? theme.colors.raised : theme.colors.wash,
  }),
}));
