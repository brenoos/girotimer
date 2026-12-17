import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';

import { parseMoves, type Move } from '@/core/cube/state';
import type { CubeEffect } from '@/core/smartCube/solving';
import { cubeSolve, useCubeSolve } from '@/state/cubeSolve';
import { subscribeToCube } from '@/state/device';

import type { useTimerEngine } from './useTimerEngine';

type Commands = ReturnType<typeof useTimerEngine>['cube'];

const NONE: readonly Move[] = [];

/** The timers on the screen, one over the other: only the last hears the cube. */
const timers: object[] = [];

/**
 * Follows the solve on the connected cube and drives the timer with it, while
 * `following`.
 */
export function useCubeTimer(
  following: boolean,
  scramble: string | null,
  commands: Commands,
  inspection: boolean,
) {
  const front = useIsFocused();
  const moves = useMemo(
    () => (following && scramble ? (parseMoves(scramble) ?? NONE) : NONE),
    [following, scramble],
  );
  const latest = useRef({ front, commands });
  useEffect(() => {
    latest.current = { front, commands };
  });

  const self = useRef({});
  useEffect(() => {
    const own = self.current;
    timers.push(own);
    return () => void timers.splice(timers.indexOf(own), 1);
  }, []);

  useEffect(() => {
    const isHeard = () => timers[timers.length - 1] === self.current;
    const act = (effects: CubeEffect[]) => {
      const { commands: timer, front: inFront } = latest.current;
      for (const effect of effects) {
        if (effect.kind === 'ready' && inFront) timer.say('ready');
        else if (effect.kind === 'unready') timer.say('unready');
        else if (effect.kind === 'start') timer.say('start');
        else if (effect.kind === 'stop') {
          const { ms, byHand, penalty } = effect.result;
          timer.say('stop', byHand ? undefined : ms, penalty);
        }
      }
    };
    if (isHeard()) act(cubeSolve.begin(moves));
    if (moves.length === 0) return;
    return subscribeToCube((signal) => {
      if (!isHeard()) return;
      if (signal.kind === 'disconnected') {
        latest.current.commands.lost();
        act(cubeSolve.begin(NONE));
      } else if (signal.kind === 'move' || signal.kind === 'jump') {
        act(cubeSolve.hear(signal, latest.current.front));
      }
    });
  }, [moves]);

  // Scrambled while the timer wasn't in front, or before inspection was turned on.
  useEffect(() => {
    if (front && useCubeSolve.getState().phase === 'ready') latest.current.commands.say('ready');
  }, [front, inspection]);
}
