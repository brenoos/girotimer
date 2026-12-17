/**
 * A version in the store newer than the one installed must be taken: the app
 * shows only the screen that sends to the store. What comes over the air
 * (EAS Update) never asks; only a new build does, since it brings native code
 * an update can't.
 *
 * It is never asked in the middle of something: when the app opens, or when it
 * comes back after a while to one of the main pages with no solve under way.
 * Without a network, or with any doubt, the app opens as always.
 */

/** A version reaches every country's App Store within hours: wait a day before asking. */
export const STORE_GRACE_MS = 24 * 60 * 60 * 1_000;

/** Back in front after this long, look again (for a new store version or update). */
export const LOOK_AGAIN_MS = 60 * 60 * 1_000;

/** What the store says of its latest version. */
export type StoreRelease = {
  version: string;
  /** When it was published, in ms; null when the store doesn't say. */
  releasedAt: number | null;
  /** The oldest system it installs on (iOS), null when not said. */
  minimumSystemVersion: string | null;
  /** The app's page in the store. */
  url: string;
};

function parts(version: string): number[] {
  return version
    .trim()
    .split('.')
    .map((part) => {
      const number = Number.parseInt(part, 10);
      return Number.isFinite(number) ? number : 0;
    });
}

/** Negative when `left` is older than `right`, 0 when the same, positive when newer. */
export function compareVersions(left: string, right: string): number {
  const leftParts = parts(left);
  const rightParts = parts(right);
  const length = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export type StoreCheck = {
  /** The version of the build running (not of an update over the air). */
  installed: string;
  release: StoreRelease | null;
  /** The device's system version. */
  systemVersion: string;
  now: number;
};

/** The store has a newer version this device can install, out for long enough. */
export function mustUpdate({ installed, release, systemVersion, now }: StoreCheck): boolean {
  if (release === null || release.releasedAt === null) return false;
  if (compareVersions(installed, release.version) >= 0) return false;
  if (now - release.releasedAt < STORE_GRACE_MS) return false;
  if (
    release.minimumSystemVersion !== null &&
    compareVersions(systemVersion, release.minimumSystemVersion) < 0
  ) {
    return false;
  }
  return true;
}

/**
 * The App Store's answer for the app (itunes.apple.com/lookup), or null when
 * it isn't there (not published, not in this country) or doesn't read.
 */
export function readAppStoreLookup(data: unknown): StoreRelease | null {
  if (typeof data !== 'object' || data === null) return null;
  const results = (data as { results?: unknown }).results;
  if (!Array.isArray(results) || results.length === 0) return null;
  const first = results[0] as Record<string, unknown>;
  const { version, currentVersionReleaseDate, minimumOsVersion, trackViewUrl } = first;
  if (typeof version !== 'string' || typeof trackViewUrl !== 'string') return null;
  const releasedAt =
    typeof currentVersionReleaseDate === 'string' ? Date.parse(currentVersionReleaseDate) : NaN;
  return {
    version,
    releasedAt: Number.isFinite(releasedAt) ? releasedAt : null,
    minimumSystemVersion: typeof minimumOsVersion === 'string' ? minimumOsVersion : null,
    url: trackViewUrl,
  };
}

export type LookMoment = {
  /** How long the app was away, in ms; null when it is just opening. */
  awayMs: number | null;
  /** It is on one of the main pages (see `isMainPage` in ./update). */
  mainPage: boolean;
  /** A solve is held or running. */
  solving: boolean;
};

/** When to ask the store: as the app opens, or back after a while with nothing under way. */
export function shouldLook({ awayMs, mainPage, solving }: LookMoment): boolean {
  if (awayMs === null) return true;
  return awayMs >= LOOK_AGAIN_MS && mainPage && !solving;
}
