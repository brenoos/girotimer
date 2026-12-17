import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

import { useLiveQuery as usePlainLiveQuery } from './liveQuery';

/**
 * The first paint waits for the data on screen.
 *
 * Every live query starts empty and fills in a moment later, so right after
 * launch (or a reload on web) the timer would show 0.00, the averages dashes
 * and the lists their empty states, then jump to the real values. Until the
 * first results of the queries on screen arrive, the app stays hidden (behind
 * the splash screen on native, the page's background on web). Only startup
 * waits: once settled, later queries fill in as usual.
 */

/** Never hide the app longer than this, whatever is still loading. */
const LONGEST_WAIT_MS = 1500;

let settled = false;
let waiting = 0;
const listeners = new Set<() => void>();
let checkScheduled = false;

function settle() {
  if (settled) return;
  settled = true;
  for (const listener of listeners) listener();
}

/**
 * Settles once nothing is waiting. Checked a frame later, so the components
 * mounting in the same pass register first.
 */
function scheduleCheck() {
  if (settled || checkScheduled) return;
  checkScheduled = true;
  requestAnimationFrame(() => {
    checkScheduled = false;
    if (waiting === 0) settle();
  });
}

/** Holds the first paint while `loading` is true (startup only). */
export function useHoldFirstPaint(loading: boolean) {
  useLayoutEffect(() => {
    if (!loading || settled) return;
    waiting++;
    return () => {
      waiting--;
      scheduleCheck();
    };
  }, [loading]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const isSettled = () => settled;

/** Whether the first data has arrived (or the wait ran out). */
export function useFirstPaintSettled(): boolean {
  const current = useSyncExternalStore(subscribe, isSettled, isSettled);
  useEffect(() => {
    if (settled) return;
    // Nothing may register at all (an empty screen): check after mounting.
    scheduleCheck();
    const timer = setTimeout(settle, LONGEST_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  return current;
}

/**
 * A live query (see liveQuery.ts) that holds the first paint until its first
 * result. Use this one in screens.
 */
export const useLiveQuery: typeof usePlainLiveQuery = (query, dependencies) => {
  const result = usePlainLiveQuery(query, dependencies);
  useHoldFirstPaint(result.updatedAt === undefined && result.error === undefined);
  return result;
};
