import { useRef, type ComponentRef } from 'react';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import type { Precision } from '@/core/format/time';
import { bestStages } from '@/core/replay/compare';
import { positionOfStep, type Replay, type ReplayStep } from '@/core/replay/timeline';
import type { Solve } from '@/db/schema';

import { useReveal } from '../components/Screen';
import { Figures } from './Figures';
import { Player } from './Player';
import { Reconstruction } from './Reconstruction';
import { StageTable } from './StageTable';
import { usePlayback } from './usePlayback';
import { useSessionStages } from './useSessionStages';

/**
 * A solve made with a smart cube: the cube solving itself again, and what the
 * solve was made of. It starts over with another replay (give it a `key`).
 */
export function SolveReplay({
  solve,
  replay,
  title,
  precision,
}: {
  solve: Pick<Solve, 'sessionId' | 'scramble' | 'penalty'>;
  replay: Replay;
  /** The time and the puzzle, for the text of the reconstruction. */
  title: string;
  precision: Precision;
}) {
  const playback = usePlayback(replay);
  const { averages, bests } = useSessionStages(solve.sessionId);
  const best = solve.penalty === 'dnf' ? [] : bestStages(replay.steps, bests);
  const reveal = useReveal();
  const player = useRef<ComponentRef<typeof View>>(null);
  const jump = (step: ReplayStep) => {
    playback.goTo(positionOfStep(step));
    reveal(player.current);
  };

  return (
    <View style={styles.frame}>
      <View ref={player} collapsable={false}>
        <Player replay={replay} playback={playback} best={best} precision={precision} />
      </View>
      {replay.steps.length > 0 ? (
        <StageTable
          replay={replay}
          playback={playback}
          averages={averages}
          best={best}
          precision={precision}
          onJump={jump}
        />
      ) : null}
      <Figures replay={replay} precision={precision} />
      <Reconstruction replay={replay} title={title} scramble={solve.scramble} onJump={jump} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  frame: { marginBottom: theme.space.xxl },
}));
