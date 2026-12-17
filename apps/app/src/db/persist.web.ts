let requested = false;

/**
 * Asks the browser to keep this site's storage (where SQLite lives) instead
 * of clearing it when disk space runs low or the site goes unused for a
 * while. Called once there is data worth keeping (after a solve), because
 * Firefox may show a prompt. Chrome grants it silently based on engagement;
 * Safari keeps data for sites added to the home screen.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (requested) return false;
  requested = true;
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
