/**
 * On web a new version of the app installs in the background (the service
 * worker) while the page keeps running its own. Taking it is a reload, so it
 * waits for a moment when nothing is lost: no solve under way or just
 * stopped, nothing being written to the database, no sheet or menu open
 * (something may be half typed), on one of the main pages (not a training,
 * not a sheet), and nobody watching: the page is hidden, or the person has
 * just moved to another page. Or the app is only opening: the new version
 * was found while the opening was on screen and nobody has touched or typed
 * since, so the reload costs nothing but a second opening.
 */
export type UpdateMoment = {
  /** The database is open and quiet, and no solve is under way or just stopped. */
  settled: boolean;
  /** A sheet or a menu is open. */
  layerOpen: boolean;
  /** The address shown (its path). */
  pathname: string;
  /** The page is out of sight. */
  hidden: boolean;
  /** The person moved to another page since the new version was found. */
  navigated: boolean;
  /**
   * The new version was found while the app was opening (its opening on
   * screen), and nobody has touched or typed since.
   */
  opening: boolean;
};

/** The timer, times, stats, sessions and the training's list. */
export function isMainPage(pathname: string): boolean {
  return /^\/(history|stats|sessions|practice)?$/.test(pathname);
}

export function canUpdate(moment: UpdateMoment): boolean {
  return (
    moment.settled &&
    !moment.layerOpen &&
    isMainPage(moment.pathname) &&
    (moment.hidden || moment.navigated || moment.opening)
  );
}

/**
 * A part of the app that is loaded when first needed (a screen) couldn't be:
 * the page runs a version whose files the server no longer has.
 */
export function isMissingCode(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === 'AsyncRequireError' ||
    /^Loading module .* failed/.test(error.message) ||
    // The file came back as a page (a host that answers any address with it).
    /^Requiring unknown module/.test(error.message)
  );
}

/** Reloading for missing code happens once in a while, never in a loop. */
export const RELOAD_PAUSE_MS = 30_000;

export function mayReload(lastReloadAt: number | null, now: number): boolean {
  return lastReloadAt === null || now - lastReloadAt > RELOAD_PAUSE_MS || now < lastReloadAt;
}
