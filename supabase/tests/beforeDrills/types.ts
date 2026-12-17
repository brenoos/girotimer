/* The app from before drills (d750a3a), kept as it was, for the tests that mix versions. */

/** One session or solve as it travels between a device and the account's server. */
export type SyncKind = 'session' | 'solve';

export type SyncRow = {
  kind: SyncKind;
  id: string;
  /** When it last changed, in the server's clock. The newest change wins. */
  stamp: number;
  deleted: boolean;
  /** The row's columns; null once deleted. */
  data: Record<string, unknown> | null;
};

export type PulledPage = {
  rows: SyncRow[];
  /** The server's clock, to correct this device's. */
  now: number;
  /** The account's revision once everything up to this page was read. */
  revision: number;
  /** Where the next page starts; null on the last one. */
  next: string | null;
};

export type PushResult = { now: number; previousRevision: number; revision: number };

/** Who is asking: the server leaves out of a pull what this device itself sent. */
export type Caller = { deviceId: string; revision: number };

/** The account's server, as the engine sees it. */
export interface SyncServer {
  /** Rows other devices changed after the caller's revision, a page at a time. */
  pull(caller: Caller, after: string | null): Promise<PulledPage>;
  /**
   * Saves the rows. One that another device changed after the caller's
   * revision is only replaced by a newer stamp; the rest always are, since
   * the caller had already seen what it replaces.
   */
  push(caller: Caller, rows: readonly SyncRow[]): Promise<PushResult>;
}

export type AccountContents = {
  sessions: number;
  solves: number;
  /** Grows with every change, so it tells whether the account is still the same. */
  revision: number;
};

export type PendingEntry = {
  sequence: number;
  kind: SyncKind;
  id: string;
  /** In this device's clock. */
  changedAt: number;
  deleted: boolean;
  data: Record<string, unknown> | null;
};

export type SqlValue = string | number | null;

/** The few synchronous SQLite calls the store needs (expo-sqlite in the app, node:sqlite in tests). */
export interface SqlConnection {
  run(sql: string, parameters?: SqlValue[]): void;
  all<Row>(sql: string, parameters?: SqlValue[]): Row[];
  transaction(work: () => void): void;
}
