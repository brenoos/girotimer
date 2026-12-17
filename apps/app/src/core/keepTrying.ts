const pauseFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs an operation until it works: once, and once more after each of the
 * pauses. If none works, it fails with what the last one said.
 */
export async function keepTrying<Result>(
  operation: () => Promise<Result>,
  pauses: readonly number[],
  pause: (ms: number) => Promise<void> = pauseFor,
): Promise<Result> {
  for (const ms of pauses) {
    try {
      return await operation();
    } catch {
      await pause(ms);
    }
  }
  return operation();
}
