import { useEffect, useMemo, useRef } from 'react';

import { toHands } from '@/core/cube/moves';
import { shortestCross } from '@/core/cube/solver/cross';
import type { Move } from '@/core/cube/state';

import { CubeView } from '../cube/CubeView';
import type { Outcome } from './useRun';
import { heldFacelets, useShownCube } from './useHeldCube';

/** How long each turn of the way stays before the next one. */
const STEP_MS = 520;
/** Seen from a little below: that's where the cross is made. */
const PITCH = -0.5;

/** The shortest cross of a try, as the hands make it with its face at the bottom. */
export function useShortest({ facelets, face }: Pick<Outcome, 'facelets' | 'face'>) {
  return useMemo(() => toHands(shortestCross(facelets, face), face), [facelets, face]);
}

/**
 * The cube of a cross, with only the pieces of the cross in color. Each time `showing`
 * grows, the shortest way is made on it, from the beginning.
 */
export function ShortestCross({
  outcome,
  moves,
  showing,
  size,
}: {
  outcome: Pick<Outcome, 'facelets' | 'face'>;
  moves: readonly Move[];
  showing: number;
  size: number;
}) {
  const { facelets, face } = outcome;
  const { motion, paint } = useShownCube(facelets, face, 'cross');
  const { turn, show } = motion;
  const start = useMemo(() => heldFacelets(facelets, face, 'cross'), [facelets, face]);
  const shown = useRef(showing);
  useEffect(() => {
    if (shown.current === showing) return;
    shown.current = showing;
    show(start);
    const timers = moves.map((move, index) => setTimeout(() => turn(move), (index + 1) * STEP_MS));
    return () => timers.forEach(clearTimeout);
  }, [showing, moves, show, start, turn]);
  return <CubeView motion={motion} size={size} pitch={PITCH} paint={paint} />;
}
