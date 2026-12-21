/**
 * The system's own stars (the App Store's and Google Play's review dialog) are
 * asked for once on each device, ever: whoever didn't rate isn't asked again.
 * The system never says whether its dialog showed or what was answered, so
 * "once" counts our asking.
 *
 * It comes after a best, a moment after its notice, to someone who has used
 * the session for a while (the first solves of a new session are all bests),
 * and never over something: a solve, zen mode, a sheet or a menu, a screen
 * opened over the timer (Settings, Bluetooth) or another tab, or the screen
 * that sends to the store for a new version.
 */

/** The session has this many solves, counting the one that set the best. */
export const REVIEW_FROM_SOLVES = 50;

/** The session's oldest solve is at least this old. */
export const REVIEW_FROM_MS = 3 * 24 * 60 * 60 * 1_000;

/** The best's notice is read first. */
export const REVIEW_DELAY_MS = 2_000;

export type ReviewMoment = {
  /** When this device was asked, in ms; null when it never was. */
  askedAt: number | null;
  /** How many solves the session has. */
  solveCount: number;
  /** When the session's oldest solve was made, in ms; null without one. */
  oldestSolveAt: number | null;
  now: number;
  /** The timer is the screen in front: no other tab, nothing opened over it. */
  timerInFront: boolean;
  /** A solve is held or running. */
  solving: boolean;
  zen: boolean;
  /** A sheet or a menu is open. */
  layerOpen: boolean;
  /** A newer version in the store has taken the whole app. */
  updateRequired: boolean;
};

export function shouldAskReview(moment: ReviewMoment): boolean {
  if (moment.askedAt !== null) return false;
  if (!moment.timerInFront) return false;
  if (moment.solving || moment.zen || moment.layerOpen || moment.updateRequired) return false;
  if (moment.solveCount < REVIEW_FROM_SOLVES) return false;
  if (moment.oldestSolveAt === null) return false;
  return moment.now - moment.oldestSolveAt >= REVIEW_FROM_MS;
}

/**
 * The store's page where a review is written, from the app's page there
 * (`STORE_URLS`); null while the app isn't in that store.
 */
export function reviewPage(
  store: 'appStore' | 'googlePlay',
  page: string | null,
  applicationId: string | null,
): string | null {
  if (page === null) return null;
  if (store === 'appStore') return `${page}?action=write-review`;
  if (applicationId === null) return null;
  return `market://details?id=${encodeURIComponent(applicationId)}&showAllReviews=true`;
}
