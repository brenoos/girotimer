/* The app from before drills (d750a3a), kept as it was, for the tests that mix versions. */

import type { LocalContents } from './store';
import type { AccountContents } from './types';

/**
 * What to do when signing in:
 * - `continue`: the device already belongs to this account;
 * - `join`: one side is empty, so nothing can be mixed up or lost;
 * - `ask`: both have data, or the device's is from another account.
 */
export type Joining = 'continue' | 'join' | 'ask';

type Counts = Pick<AccountContents, 'sessions' | 'solves'>;

/** A single session with no solves is the one the app creates by itself. */
export function isEmpty({ sessions, solves }: Counts): boolean {
  return solves === 0 && sessions <= 1;
}

export function decideJoining(accountId: string, local: LocalContents, account: Counts): Joining {
  if (local.linkedTo === accountId) return 'continue';
  if (isEmpty(local)) return 'join';
  if (local.linkedTo !== null) return 'ask';
  return account.sessions === 0 && account.solves === 0 ? 'join' : 'ask';
}
