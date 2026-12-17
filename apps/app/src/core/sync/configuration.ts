export type SyncConfiguration = { url: string; key: string };

/** Servers on this computer, for development. */
const LOCAL = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/?$/;

/**
 * The account server's address and public key, or null when there is none:
 * then the app has no accounts and everything else works the same. Anything
 * that isn't a public key is refused, because whatever is built into the app
 * can be read by anyone. (scripts/check-secrets.mjs stops the build earlier.)
 */
export function readConfiguration(
  url: string | undefined,
  key: string | undefined,
): SyncConfiguration | null {
  if (!url || !key) return null;
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return null;
  if (!/^https:\/\/[a-z0-9.-]+\/?$/.test(url) && !LOCAL.test(url)) return null;
  return { url: url.replace(/\/$/, ''), key };
}
