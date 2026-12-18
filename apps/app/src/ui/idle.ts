/** A task waits this long at most for a moment with nothing else to do. */
const LONGEST_WAIT_MS = 2_000;
/** Without `requestIdleCallback` (Safari): a moment after the frame. */
const FALLBACK_MS = 200;

/** Runs `task` once the page has nothing else to do; returns what calls it off. */
export function whenIdle(task: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(() => task(), { timeout: LONGEST_WAIT_MS });
    return () => cancelIdleCallback(handle);
  }
  const timer = setTimeout(task, FALLBACK_MS);
  return () => clearTimeout(timer);
}
