import { useEffect, useState, useSyncExternalStore } from 'react';

import { createFollower, type Followed, type FollowerEvents } from '@/core/drills/follower';
import type { Target } from '@/core/drills/scrambler';
import { subscribeToCube, useDevice } from '@/state/device';

import { scrambler } from './scrambler';

/** Follows the connected cube through the tries of a training. */
export function useFollower(target: Target | null, events: FollowerEvents) {
  const [follower] = useState(() =>
    createFollower({
      wayTo: (to, from) => scrambler().wayTo(to, from),
      now: () => performance.now(),
    }),
  );
  useEffect(() => follower.listen(events));

  useEffect(() => follower.aim(target), [follower, target]);

  useEffect(() => {
    // What it is now, and when that begins or stops being known.
    let { facelets } = useDevice.getState();
    follower.connect(facelets);
    return subscribeToCube((signal) => {
      if (signal.kind === 'disconnected') {
        facelets = null;
        follower.connect(null);
      } else if (signal.kind === 'move' || signal.kind === 'jump') {
        const wasKnown = facelets !== null;
        facelets = signal.facelets;
        if (wasKnown) follower.hear(signal);
        else follower.connect(facelets);
      }
    });
  }, [follower]);

  const shown: Followed = useSyncExternalStore(follower.subscribe, follower.shown, follower.shown);
  return { follower, shown };
}
