import { useEffect, useMemo, useRef } from 'react';

import { masked, type Mask } from '@/core/cube/mask';
import { handsFacelets, toHands, trueFace } from '@/core/cube/moves';
import { FACES, SOLVED, type Face, type Facelets } from '@/core/cube/state';
import { subscribeToCube, useDevice } from '@/state/device';

import type { CubePaint } from '../cube/CubeView';
import { useCubeMotion, type CubeMotion } from '../cube/useCubeMotion';

/**
 * The cube with `cross` at the bottom, or with white up and green in front (null), and
 * only the pieces that matter: what to draw, and its colors (see `handsFacelets`).
 */
export function heldFacelets(facelets: Facelets, cross: Face | null, mask: Mask): string {
  return cross === null ? facelets : masked(handsFacelets(facelets, cross), mask, 'D');
}

export function paintOf(cross: Face | null): CubePaint | undefined {
  if (cross === null) return undefined;
  return Object.fromEntries(FACES.map((face) => [face, trueFace(face, cross)])) as CubePaint;
}

/** The connected cube, turning on the screen as the hands that hold it turn it. */
export function useHeldCube(cross: Face | null, mask: Mask): CubeMotion {
  const motion = useCubeMotion(heldFacelets(useDevice.getState().facelets ?? SOLVED, cross, mask));
  const { turn, show } = motion;
  useEffect(() => {
    const { facelets } = useDevice.getState();
    if (facelets) show(heldFacelets(facelets, cross, mask));
    return subscribeToCube((signal) => {
      if (signal.kind === 'move') {
        turn(cross === null ? signal.move : toHands([signal.move], cross)[0]!);
      } else if (signal.kind === 'jump') {
        show(heldFacelets(signal.facelets, cross, mask));
      }
    });
  }, [turn, show, cross, mask]);
  return motion;
}

/** A cube that only changes when it's another one. */
export function useShownCube(
  facelets: Facelets | null,
  cross: Face | null,
  mask: Mask,
): { motion: CubeMotion; paint: CubePaint | undefined } {
  const drawn = heldFacelets(facelets ?? SOLVED, cross, mask);
  const motion = useCubeMotion(drawn);
  const { show } = motion;
  const last = useRef(drawn);
  useEffect(() => {
    if (last.current === drawn) return;
    last.current = drawn;
    show(drawn);
  }, [drawn, show]);
  const paint = useMemo(() => paintOf(cross), [cross]);
  return { motion, paint };
}
