import { useEffect } from 'react';

/**
 * The screen stays on while `active` (a phone's browser locks it like the
 * app would). The browser lets go by itself when the page is hidden, and some
 * refuse it (battery saver): then the screen keeps its own rules.
 */
export function useAwakeWhile(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let ended = false;
    let held: WakeLockSentinel | null = null;
    navigator.wakeLock
      .request('screen')
      .then((sentinel) => {
        // The solve may have ended while the browser was answering.
        if (ended) void sentinel.release();
        else held = sentinel;
      })
      .catch(() => undefined);
    return () => {
      ended = true;
      void held?.release();
    };
  }, [active]);
}
