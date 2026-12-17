import { create } from 'zustand';

import type { Move } from '@/core/cube/state';
import {
  beginCube,
  cubeSignal,
  dropCube,
  rested,
  startByHand,
  stopByHand,
  type CubeEffect,
  type CubeOptions,
  type CubeResult,
  type CubeState,
  type CubeStep,
} from '@/core/smartCube/solving';
import type { CubeSignal } from '@/core/smartCube/tracker';

import { useDevice } from './device';
import { useScrambles } from './scramble';
import { usePreferences } from './preferences';

/**
 * The solve being followed on the connected cube (see `core/smartCube/solving`).
 * The turns of a solve change nothing that is drawn, so they aren't published.
 */
export const useCubeSolve = create<Pick<CubeState, 'phase' | 'progress' | 'made'>>(() => {
  const { phase, progress, made } = beginCube(null, []).state;
  return { phase, progress, made };
});

let state: CubeState = beginCube(null, []).state;
let result: CubeResult | null = null;

function become({ state: next, effects }: CubeStep): CubeEffect[] {
  state = next;
  const { phase, progress, made } = next;
  const shown = useCubeSolve.getState();
  if (shown.phase !== phase || shown.progress !== progress || shown.made !== made) {
    useCubeSolve.setState({ phase, progress, made });
  }
  for (const effect of effects) {
    if (effect.kind === 'stop') result = effect.result;
    if (effect.kind === 'skip') useScrambles.getState().advance();
  }
  return effects;
}

const options = (front: boolean): CubeOptions => {
  const { cubeStart, cubeSkips } = usePreferences.getState();
  return { startOnTurn: front && cubeStart === 'turn', skipByTurning: front && cubeSkips };
};

/**
 * What may be done to it. Each answers with what there is to do about it.
 * `front`: the timer is the screen in front; under another, turns start nothing.
 */
export const cubeSolve = {
  begin: (scramble: readonly Move[]): CubeEffect[] => {
    const wasReady = state.phase === 'ready';
    result = null;
    const effects = become(beginCube(useDevice.getState().facelets, scramble));
    return wasReady && state.phase !== 'ready' ? [{ kind: 'unready' }] : effects;
  },
  hear: (signal: CubeSignal, front: boolean) =>
    become(cubeSignal(state, signal, options(front), performance.now())),
  /** The hand started the time. */
  start: () => void become({ state: startByHand(state, performance.now()), effects: [] }),
  /** The hand stopped it. */
  stop: () => void become(stopByHand(state, performance.now())),
  /** The solve was given up. */
  drop: () => {
    result = null;
    become({ state: dropCube(state), effects: [] });
  },
  /**
   * The timer ended a solve this wasn't following (the inspection ran out). True
   * if one had just begun: the timer is running, and nothing would stop it.
   */
  rest: (): boolean => {
    const { phase } = state;
    if (phase === 'ready' || phase === 'solving') become({ state: rested(state), effects: [] });
    return phase === 'solving';
  },
  /** How the solve that just ended went; null when no cube was following it. */
  takeResult: (): CubeResult | null => {
    const taken = result;
    result = null;
    return taken;
  },
};
