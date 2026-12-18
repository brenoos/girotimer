import { useUndo } from '@/state/undo';

/**
 * From this many rows a change takes long enough to say so. On web the
 * database answers synchronously, so the page stands still while it works:
 * 130 thousand solves took from 5 to 22 seconds.
 */
export const MANY_ROWS = 1_000;

/** A hidden page draws no frames: the work doesn't wait for one longer than this. */
const LONGEST_WAIT_MS = 250;

/**
 * Resolves once what was just set is on screen. React may only draw it after
 * the next frame begins, so this waits for the one after that, and for its
 * paint: a frame's callbacks run before it is painted.
 */
export function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, LONGEST_WAIT_MS);
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        setTimeout(() => {
          clearTimeout(timer);
          resolve();
        }, 0),
      ),
    );
  });
}

/**
 * Runs work on many rows saying what it does in the undo bar, drawn before
 * the work begins so it stays on screen while the page stands still. With no
 * message (a few rows) it only runs it.
 */
export async function whileWorking<Result>(
  message: string | null,
  work: () => Promise<Result>,
): Promise<Result> {
  if (message === null) return work();
  const id = useUndo.getState().work(message);
  await afterPaint();
  try {
    return await work();
  } finally {
    useUndo.getState().dismiss(id);
  }
}
