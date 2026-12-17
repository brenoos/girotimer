import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useId } from 'react';

/**
 * The screen stays on while `active`: a solve of a big cube, or blindfolded,
 * runs for minutes without a touch, and the phone would lock in the middle.
 */
export function useAwakeWhile(active: boolean) {
  const tag = useId();
  useEffect(() => {
    if (!active) return;
    // A screen that locks anyway is no reason to stop the solve.
    activateKeepAwakeAsync(tag).catch((error: unknown) => console.warn('Keep awake:', error));
    return () => {
      // On Android this fails when the activity is gone, and then nothing is held.
      deactivateKeepAwake(tag).catch(() => undefined);
    };
  }, [active, tag]);
}
