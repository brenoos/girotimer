/** The app from before drills (d750a3a), kept as it was, for the tests that mix versions. */

import type { SyncStore } from './store';
import type { AccountContents, Caller, PendingEntry, SyncRow, SyncServer } from './types';

/** Limits of one request to the server. */
export const PUSH_ROWS = 400;
export const PUSH_CHARACTERS = 500_000;

export type SyncOptions = {
  now: () => number;
  /** A new random id, for a device that has to start over. */
  newDeviceId: () => string;
  /** Lets the app breathe between steps of a large download. */
  pause?: () => Promise<void>;
  /** False stops between steps (signed out, a solve about to start); what was done stays. */
  shouldContinue?: () => boolean;
  /** The app's own empty session, dropped if the account already has sessions. */
  starter?: string | null;
};

/** What the server accepts for one row, with room to spare. */
const ROW_CHARACTERS = 60_000;

/**
 * A row too large for the server goes without what makes it large (the moves,
 * the end of the comment), instead of stopping everything else from syncing.
 */
function trimmed(data: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!data || JSON.stringify(data).length <= ROW_CHARACTERS) return data;
  const shorten = (value: unknown) => (typeof value === 'string' ? value.slice(0, 4_000) : value);
  return {
    ...Object.fromEntries(Object.entries(data).map(([key, value]) => [key, shorten(value)])),
    ...('movesJson' in data ? { movesJson: null } : {}),
  };
}

/** The first entries of `entries` that fit one request, as rows in the server's clock. */
function batch(entries: readonly PendingEntry[], clockOffset: number) {
  const rows: SyncRow[] = [];
  const sequences: number[] = [];
  let characters = 0;
  for (const { sequence, kind, id, changedAt, deleted, data } of entries) {
    const stamp = changedAt + clockOffset;
    const row: SyncRow = { kind, id, stamp, deleted, data: trimmed(data) };
    characters += JSON.stringify(row).length;
    if (rows.length > 0 && characters > PUSH_CHARACTERS) break;
    rows.push(row);
    sequences.push(sequence);
  }
  return { rows, sequences };
}

/**
 * Brings this device and the account to the same data: reads what changed on
 * the server, then sends what changed here, until neither has news. Safe to
 * interrupt anywhere: the revision only moves once its rows are written, and
 * a change only leaves the outbox once the server has it.
 *
 * Returns false if it was stopped by `shouldContinue`.
 */
export async function synchronize(
  store: SyncStore,
  server: SyncServer,
  options: SyncOptions,
): Promise<boolean> {
  const { now, newDeviceId, pause, shouldContinue = () => true } = options;
  let starter = options.starter ?? null;
  let clockOffset = 0;

  const caller = () => {
    const { deviceId, revision } = store.state();
    if (!deviceId) throw new Error('This device is not linked to an account');
    return { deviceId, revision };
  };

  const pullEverything = async (): Promise<boolean> => {
    const asking = caller();
    const since = asking.revision;
    const rows: SyncRow[] = [];
    let after: string | null = null;
    let revision = since;
    do {
      const askedAt = now();
      const page = await server.pull(asking, after);
      if (!shouldContinue()) return false;
      clockOffset = page.now - Math.round((askedAt + now()) / 2);
      if (page.revision < since) {
        // The server went back (restored from a backup): start over and send it all.
        store.startOver(newDeviceId());
        return pullEverything();
      }
      rows.push(...page.rows);
      revision = page.revision;
      after = page.next;
    } while (after !== null);

    await store.apply(rows, { clockOffset, now, pause });
    if (starter && rows.some((row) => row.kind === 'session' && !row.deleted)) {
      store.dropStarter(starter);
    }
    starter = null;
    store.setRevision(revision);
    return true;
  };

  if (!(await pullEverything())) return false;

  for (;;) {
    const { rows, sequences } = batch(store.pending(PUSH_ROWS), clockOffset);
    if (rows.length === 0) return true;
    if (!shouldContinue()) return false;
    const result = await server.push(caller(), rows);
    if (!shouldContinue()) return false;
    store.acknowledge(sequences);
    if (result.previousRevision === store.state().revision) {
      // Nobody else wrote in between: what was just sent is all that's new.
      store.setRevision(result.revision);
    } else if (!(await pullEverything())) {
      return false;
    }
  }
}

/** What was on the device changed since the person was asked; nothing was deleted. */
export class LocalDataChangedError extends Error {}

/** What is in the account changed since the person was asked; nothing was deleted. */
export class AccountChangedError extends Error {}

type Download = { rows: SyncRow[]; clockOffset: number; revision: number };

/** Everything in the account, read in one go. Null if stopped. */
async function downloadAccount(
  server: SyncServer,
  deviceId: string,
  { now, shouldContinue = () => true }: Pick<SyncOptions, 'now' | 'shouldContinue'>,
): Promise<Download | null> {
  const caller: Caller = { deviceId, revision: 0 };
  const rows: SyncRow[] = [];
  let after: string | null = null;
  let clockOffset = 0;
  let revision = 0;
  do {
    const askedAt = now();
    const page = await server.pull(caller, after);
    if (!shouldContinue()) return null;
    clockOffset = page.now - Math.round((askedAt + now()) / 2);
    rows.push(...page.rows);
    revision = page.revision;
    after = page.next;
  } while (after !== null);
  return { rows, clockOffset, revision };
}

type ReplaceOptions = Pick<SyncOptions, 'now' | 'pause' | 'shouldContinue'> & {
  accountId: string;
  /** A new one, so the account is read whole. */
  deviceId: string;
  /** What the person saw of this device (`store.contents()`) when choosing. */
  version: number;
};

/**
 * Replaces what is on this device with what is in the account. Downloads
 * everything first; only then, in one transaction, throws away what was here
 * and links the device. Interrupted before that, nothing changed; after it,
 * the next `synchronize` downloads again what is missing. Refuses if anything
 * was recorded here since the person chose.
 */
export async function replaceWithAccount(
  store: SyncStore,
  server: SyncServer,
  options: ReplaceOptions,
): Promise<boolean> {
  const { now, pause, accountId, deviceId, version } = options;
  const download = await downloadAccount(server, deviceId, options);
  if (!download) return false;
  if (store.contents().version !== version) throw new LocalDataChangedError();
  store.discardAndLink(accountId, deviceId);
  await store.apply(download.rows, { clockOffset: download.clockOffset, now, pause });
  store.setRevision(download.revision);
  return true;
}

/**
 * Makes the account hold only what is on this device: what is only in the
 * account is deleted from it, and so from the person's other devices. Reads
 * the account first and refuses if it, or this device, isn't what the person
 * saw when choosing. Then, in one transaction, links the device and notes
 * what to send and what to delete; `synchronize` sends it, also if the app
 * closes in between.
 *
 * A solve recorded on another device that this one never saw (it was offline)
 * is not deleted: nobody was asked about it.
 */
export async function replaceAccount(
  store: SyncStore,
  server: SyncServer,
  options: ReplaceOptions & { account: AccountContents },
): Promise<boolean> {
  const { now, accountId, deviceId, version, account } = options;
  const download = await downloadAccount(server, deviceId, options);
  if (!download) return false;
  const live = download.rows.filter((row) => !row.deleted);
  if (download.revision !== account.revision) throw new AccountChangedError();
  if (store.contents().version !== version) throw new LocalDataChangedError();
  store.linkReplacing(accountId, deviceId, download.revision, live, now());
  return true;
}
