import { readDrill, readSession, readSolve, type BackupData } from '../backup';

import { isAccountFull } from './requests';
import type { SyncStore } from './store';
import {
  FIRST_KINDS,
  SYNC_KINDS,
  type AccountContents,
  type Caller,
  type PendingEntry,
  type SyncKind,
  type SyncRow,
  type SyncServer,
} from './types';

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

/** The latest moment the server takes: 15 digits. */
const LATEST_STAMP = 999_999_999_999_999;

/**
 * When a row changed, in the server's clock, as the server takes it: a whole
 * number, never negative. A solve imported without a date is from 0, and with
 * this clock ahead of the server's it would be from before that: refused, and
 * everything else waiting with it.
 */
const stampOf = (changedAt: number, clockOffset: number) =>
  Math.min(LATEST_STAMP, Math.max(0, Math.round(changedAt + clockOffset)));

/** The first entries of `entries` that fit one request, as rows in the server's clock. */
function batch(entries: readonly PendingEntry[], clockOffset: number) {
  const rows: SyncRow[] = [];
  const sequences: number[] = [];
  let characters = 0;
  for (const { sequence, kind, id, changedAt, deleted, data } of entries) {
    const stamp = stampOf(changedAt, clockOffset);
    const row: SyncRow = { kind, id, stamp, deleted, data: trimmed(data) };
    characters += JSON.stringify(row).length;
    if (rows.length > 0 && characters > PUSH_CHARACTERS) break;
    rows.push(row);
    sequences.push(sequence);
  }
  return { rows, sequences };
}

type ReadOptions = Pick<SyncOptions, 'now' | 'shouldContinue'>;

type Reading = {
  rows: SyncRow[];
  /** Server clock minus this device's clock, in ms. */
  clockOffset: number;
  /** The account's revision; less than the caller's if the server went back. */
  revision: number;
  /** Whether the server looked for drills too, on every page. */
  withDrills: boolean;
};

/** Every page of these kinds after the caller's revision. Null if stopped. */
async function read(
  server: SyncServer,
  caller: Caller,
  kinds: readonly SyncKind[],
  { now, shouldContinue = () => true }: ReadOptions,
): Promise<Reading | null> {
  const rows: SyncRow[] = [];
  let after: string | null = null;
  let clockOffset = 0;
  let revision = caller.revision;
  let withDrills = kinds.includes('drill');
  do {
    const askedAt = now();
    const page = await server.pull(caller, after, kinds);
    if (!shouldContinue()) return null;
    clockOffset = page.now - Math.round((askedAt + now()) / 2);
    revision = page.revision;
    withDrills = withDrills && page.kinds?.includes('drill') === true;
    if (revision < caller.revision) break;
    rows.push(...page.rows);
    after = page.next;
  } while (after !== null);
  return { rows: newest(rows), clockOffset, revision, withDrills };
}

/**
 * A row changed between two pages comes in both: only what it is now counts.
 * Otherwise one deleted and put back meanwhile would be written and then deleted.
 */
function newest(rows: readonly SyncRow[]): SyncRow[] {
  return [...new Map(rows.map((row) => [`${row.kind} ${row.id}`, row])).values()];
}

/**
 * Brings this device and the account to the same data: reads what changed on
 * the server, then sends what changed here, until neither has news. Safe to
 * interrupt anywhere: the revision only moves once its rows are written, and
 * a change only leaves the outbox once the server has it.
 *
 * With a server that doesn't know drills, theirs wait in the outbox and
 * everything else goes on as usual. Once it does, the drills this device
 * didn't read meanwhile come first, whatever the revision it is at: only then
 * are its own sent, since sending says that what is there was seen.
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

  /** Whether the server answered for drills and this device has read all of them. */
  let drillsInStep = false;

  const pullEverything = async (): Promise<boolean> => {
    const { revision, drillsRevision } = store.state();
    const asking = caller();
    const reading = await read(server, asking, SYNC_KINDS, options);
    if (!reading) return false;
    if (reading.revision < revision) {
      // The server went back (restored from a backup): start over and send it all.
      store.startOver(newDeviceId());
      return pullEverything();
    }
    let missed: Reading | null = null;
    if (reading.withDrills && drillsRevision < revision) {
      missed = await read(server, { ...asking, revision: drillsRevision }, ['drill'], options);
      if (!missed) return false;
    }
    clockOffset = reading.clockOffset;
    drillsInStep = reading.withDrills && (missed === null || missed.withDrills);

    await store.apply(reading.rows, { clockOffset, now, pause });
    if (missed?.withDrills) {
      await store.apply(missed.rows, { clockOffset: missed.clockOffset, now, pause });
    }
    if (starter && reading.rows.some((row) => row.kind === 'session' && !row.deleted)) {
      store.dropStarter(starter);
    }
    starter = null;
    store.setRevision(reading.revision, drillsInStep);
    return true;
  };

  if (!(await pullEverything())) return false;

  /** Sends what was taken from the outbox. False if stopped. */
  const send = async ({ rows, sequences }: ReturnType<typeof batch>): Promise<boolean> => {
    if (!shouldContinue()) return false;
    const result = await server.push(caller(), rows);
    if (!shouldContinue()) return false;
    store.acknowledge(sequences);
    if (result.previousRevision === store.state().revision) {
      // Nobody else wrote in between: what was just sent is all that's new.
      store.setRevision(result.revision, drillsInStep);
      return true;
    }
    return pullEverything();
  };

  for (;;) {
    const kinds = drillsInStep ? SYNC_KINDS : FIRST_KINDS;
    const next = batch(store.pending(PUSH_ROWS, kinds), clockOffset);
    if (next.rows.length === 0) return true;
    try {
      if (!(await send(next))) return false;
    } catch (error) {
      // A full account still takes deletions, and they make room: the times
      // deleted here go first, out of their turn, then the rest is tried
      // again. Never sessions: one deleted before its solves were moved out
      // would come back on the other devices.
      if (!isAccountFull(error)) throw error;
      const freeing = kinds.filter((kind) => kind !== 'session');
      const deletions = batch(store.pending(PUSH_ROWS, freeing, true), clockOffset);
      if (deletions.rows.length === 0) throw error;
      if (!(await send(deletions))) return false;
    }
  }
}

/** What was on the device changed since the person was asked; nothing was deleted. */
export class LocalDataChangedError extends Error {}

/** What is in the account changed since the person was asked; nothing was deleted. */
export class AccountChangedError extends Error {}

/** Everything in the account. Null if stopped. */
const downloadAccount = (server: SyncServer, deviceId: string, options: ReadOptions) =>
  read(server, { deviceId, revision: 0 }, SYNC_KINDS, options);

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
  store.setRevision(download.revision, download.withDrills);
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
 * is not deleted: nobody was asked about it. Nor are the drills of an account
 * read without them.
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
  const drills = live.filter(({ kind }) => kind === 'drill').length;
  // The server may have started to answer for drills after the question, with
  // nothing else changed: nobody was told that there were any.
  if (download.revision !== account.revision || drills !== account.drills) {
    throw new AccountChangedError();
  }
  if (store.contents().version !== version) throw new LocalDataChangedError();
  store.linkReplacing(accountId, deviceId, download.revision, live, download.withDrills, now());
  return true;
}

/** What the account holds, to save to a file before replacing it. */
export async function backUpAccount(
  server: SyncServer,
  options: Pick<SyncOptions, 'now' | 'shouldContinue'> & { deviceId: string },
): Promise<BackupData | null> {
  const download = await downloadAccount(server, options.deviceId, options);
  if (!download) return null;
  const live = download.rows.filter((row) => !row.deleted);
  const readable = <Row>(kind: SyncKind, reader: (data: unknown, now: number) => Row | null) =>
    live
      .filter((row) => row.kind === kind)
      .map((row) => reader(row.data, options.now()))
      .filter((row) => row !== null);
  return {
    sessions: readable('session', readSession),
    solves: readable('solve', readSolve),
    drills: readable('drill', readDrill),
  };
}
