import * as Application from 'expo-application';
import { requireOptionalNativeModule } from 'expo';
import type * as StoreReviewType from 'expo-store-review';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { REVIEW_DELAY_MS, reviewPage, shouldAskReview } from '@/core/review';
import { useFocusMode } from '@/state/focus';
import { usePreferences } from '@/state/preferences';
import { useZen } from '@/state/zen';

import { hasLayer } from './components/layers';
import { useStoreUpdate } from './storeUpdate';
import { STORE_URLS } from './stores';

/**
 * The system's stars, asked for once after a best (rules in src/core/review.ts).
 * Loaded only if this build has the module: importing it in an older one
 * throws. In development nothing is asked by itself; try it with
 * `giroSimulatedReview.ask()` in the console, and `giroSimulatedReview.reset()`
 * to be asked again.
 */
const StoreReview: typeof StoreReviewType | null =
  requireOptionalNativeModule('ExpoStoreReview') === null
    ? null
    : // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('expo-store-review') as typeof StoreReviewType);

/** The session a best was just set in. */
export type ReviewSession = {
  solveCount: number;
  /** When its oldest solve was made, in ms. */
  oldestSolveAt: number | null;
};

let waiting: ReturnType<typeof setTimeout> | null = null;
let timerInFront = false;

/**
 * The timer says whether it is the screen in front (`useIsFocused`). A screen
 * opened over it (Settings, Bluetooth) is no layer, and neither is another
 * tab: leaving the timer drops a request that was waiting.
 */
export function useReviewTimer(inFront: boolean): void {
  useEffect(() => {
    timerInFront = inFront;
    if (!inFront && waiting !== null) {
      clearTimeout(waiting);
      waiting = null;
    }
    return () => {
      timerInFront = false;
    };
  }, [inFront]);
}

async function ask(session: ReviewSession): Promise<void> {
  if (!StoreReview) return;
  const preferences = usePreferences.getState();
  const moment = {
    askedAt: preferences.reviewAskedAt,
    solveCount: session.solveCount,
    oldestSolveAt: session.oldestSolveAt,
    now: Date.now(),
    timerInFront,
    solving: useFocusMode.getState().active,
    zen: useZen.getState().active,
    layerOpen: hasLayer(),
    updateRequired: useStoreUpdate.getState().required !== null,
  };
  if (!shouldAskReview(moment)) return;
  try {
    if (!(await StoreReview.isAvailableAsync())) return;
    // A solve may have begun, or the timer left, while the system answered.
    if (useFocusMode.getState().active || !timerInFront) return;
    // Written down first: whatever the system does with the request, it was the only one.
    preferences.setReviewAskedAt(moment.now);
    await StoreReview.requestReview();
  } catch (error) {
    console.warn('Review not asked', error);
  }
}

/** A best was just announced: a moment later, if it is the time, the system asks for a review. */
export function askForReviewAfterBest(session: ReviewSession): void {
  if (__DEV__ || !StoreReview || waiting !== null) return;
  if (usePreferences.getState().reviewAskedAt !== null) return;
  waiting = setTimeout(() => {
    waiting = null;
    void ask(session);
  }, REVIEW_DELAY_MS);
}

/** The store's page where a review is written, or null where there is none to open. */
export function reviewUrl(): string | null {
  if (Platform.OS === 'ios') return reviewPage('appStore', STORE_URLS.appStore, null);
  if (Platform.OS === 'android')
    return reviewPage('googlePlay', STORE_URLS.googlePlay, Application.applicationId);
  return null;
}

declare global {
  var giroSimulatedReview: { ask: () => void; reset: () => void } | undefined;
}

if (__DEV__) {
  globalThis.giroSimulatedReview = {
    ask: () => {
      const { reviewAskedAt, setReviewAskedAt } = usePreferences.getState();
      if (reviewAskedAt !== null) {
        console.warn('Already asked once: giroSimulatedReview.reset() first');
        return;
      }
      if (!StoreReview) {
        console.warn('This build has no expo-store-review');
        return;
      }
      setReviewAskedAt(Date.now());
      StoreReview.requestReview().catch((error: unknown) =>
        console.warn('Review not asked', error),
      );
    },
    reset: () => usePreferences.getState().setReviewAskedAt(null),
  };
}
