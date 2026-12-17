import { useIsFocused } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import {
  createPlayback,
  type Frames,
  type Playback,
  type PlaybackState,
} from '@/core/replay/playback';
import type { Replay } from '@/core/replay/timeline';

const frames: Frames = {
  now: () => performance.now(),
  request: (callback) => requestAnimationFrame(callback),
  cancel: (request) => cancelAnimationFrame(request),
};

/** Plays a solve while the screen is the one in front. */
export function usePlayback(replay: Replay): Playback {
  const [playback] = useState(() => createPlayback(replay, frames));
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) playback.pause();
  }, [focused, playback]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') playback.pause();
    });
    return () => {
      subscription.remove();
      playback.pause();
    };
  }, [playback]);
  return playback;
}

/** Part of the playback's state: the component renders when that part changes. */
export function usePlaybackState<Part extends string | number | boolean>(
  playback: Playback,
  select: (state: PlaybackState) => Part,
): Part {
  const current = () => select(playback.getState());
  return useSyncExternalStore(playback.subscribe, current, current);
}
