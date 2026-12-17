/** Native storage is not evicted by the system; see persist.web.ts for the web. */
export async function requestPersistentStorage(): Promise<boolean> {
  return true;
}
