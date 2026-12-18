import { asc, eq, inArray, sql } from 'drizzle-orm';
import { addDatabaseChangeListener } from 'expo-sqlite';

import { createSessionSolves, type SessionSolves } from '@/core/history/sessionSolves';

import type { Database } from './client';
import { suspectLoss } from './guard';
import { readRows } from './readRows';
import { listedSolve, solves, type ListedSolve } from './schema';

/** Changes closer together than this are read once. */
const SETTLE_MS = 16;
/** More rows changed at once (an import, a move, the first sync) are read with the whole session. */
const MOST_BY_ROW = 500;
/** Sessions off screen kept for when they come back, while no solve changes. */
const MOST_KEPT = 3;

export type SessionSolvesResult = {
  data: readonly ListedSolve[];
  error: Error | undefined;
  updatedAt: Date | undefined;
};

const EMPTY: SessionSolvesResult = { data: [], error: undefined, updatedAt: undefined };

/** Each solve with the rowid SQLite names when it changes. */
const READ_BACK = { rowId: sql<number>`rowid`, solve: listedSolve };

/** One session's solves, live: for `useSyncExternalStore`. */
export type SessionSolvesStore = {
  subscribe: (listener: () => void) => () => void;
  snapshot: () => SessionSolvesResult;
};
type Entry = SessionSolvesStore;

const entries = new WeakMap<Database, Map<string, Entry>>();
/** Off screen, oldest first. */
const idle: { forget: () => void }[] = [];

/**
 * One session's solves, read once for everyone who shows them, then kept in
 * step by the rows that change (`core/history/sessionSolves`): stopping the
 * timer reads one row, not the whole session again, and the timer, the list
 * and the stats share it. Off screen it is kept until a solve changes.
 */
function createEntry(
  database: Database,
  sessionId: string,
  places: { adopt: (entry: Entry) => void; drop: (entry: Entry) => void },
): Entry {
  let list: SessionSolves<ListedSolve> | null = null;
  let result = EMPTY;
  const listeners = new Set<() => void>();
  /** The rows changed since the last read; `whole` when the whole session is read again. */
  const changed = new Set<number>();
  let whole = true;
  /** Grows each time it is forgotten: a read begun before is left unused. */
  let generation = 0;
  let reading = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let watching: { remove: () => void } | null = null;

  const publish = (next: SessionSolvesResult) => {
    result = next;
    for (const listener of listeners) listener();
  };

  const readAll = () =>
    readRows(
      database
        .select(READ_BACK)
        .from(solves)
        .where(eq(solves.sessionId, sessionId))
        .orderBy(asc(solves.createdAt), asc(sql`rowid`)),
    );
  const readSome = (rowIds: number[]) =>
    readRows(
      database
        .select(READ_BACK)
        .from(solves)
        .where(inArray(sql`rowid`, rowIds)),
    );

  const read = async () => {
    if (!whole && changed.size === 0) return;
    const begun = generation;
    reading = true;
    const startedAt = performance.now();
    try {
      if (whole || list === null) {
        whole = false;
        changed.clear();
        const rows = await readAll();
        if (begun !== generation) return;
        list = createSessionSolves(sessionId, rows);
        publish({ data: list.solves(), error: undefined, updatedAt: new Date() });
      } else {
        const rowIds = [...changed];
        changed.clear();
        const rows = await readSome(rowIds);
        if (begun !== generation) return;
        if (list.apply(rowIds, rows) || result.error !== undefined) {
          publish({ data: list.solves(), error: undefined, updatedAt: new Date() });
        }
      }
    } catch (failure) {
      if (begun !== generation) return;
      const error = failure instanceof Error ? failure : new Error(String(failure));
      console.warn('Reading the solves of a session failed:', error);
      suspectLoss();
      // What this read missed is read with the rest next time.
      whole = true;
      publish({ ...result, error });
    } finally {
      if (begun === generation) reading = false;
    }
    // Reading the whole session again waits as long as the last read took; a few rows don't.
    if (whole) schedule(performance.now() - startedAt);
    else if (changed.size > 0) schedule();
  };

  const schedule = (wait = 0) => {
    if (!watching || reading) return;
    timer ??= setTimeout(
      () => {
        timer = null;
        void read();
      },
      Math.max(SETTLE_MS, wait),
    );
  };

  const forget = () => {
    generation += 1;
    reading = false;
    watching?.remove();
    watching = null;
    if (timer) clearTimeout(timer);
    timer = null;
    list = null;
    whole = true;
    changed.clear();
    result = EMPTY;
    const index = idle.findIndex((kept) => kept.forget === forget);
    if (index >= 0) idle.splice(index, 1);
    places.drop(entry);
  };

  const watch = () => {
    watching = addDatabaseChangeListener(({ tableName, rowId }) => {
      if (tableName !== 'solves') return;
      // Off screen it would be read for nothing: it is read again if it comes back.
      if (listeners.size === 0) {
        forget();
        return;
      }
      if (!whole) {
        if (typeof rowId === 'number' && Number.isFinite(rowId)) changed.add(rowId);
        else whole = true;
        if (changed.size > MOST_BY_ROW) whole = true;
        if (whole) changed.clear();
      }
      schedule();
    });
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1) {
      const index = idle.findIndex((kept) => kept.forget === forget);
      if (index >= 0) idle.splice(index, 1);
      if (!watching) {
        // New, or forgotten between being drawn and shown.
        places.adopt(entry);
        watch();
        void read();
      }
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size > 0 || !watching) return;
      idle.push({ forget });
      if (idle.length > MOST_KEPT) idle[0]!.forget();
    };
  };

  const entry: Entry = { subscribe, snapshot: () => result };
  return entry;
}

/** The solves of `sessionId`, the same store for everyone who asks. */
export function sessionSolvesOf(database: Database, sessionId: string): SessionSolvesStore {
  let byId = entries.get(database);
  if (!byId) {
    byId = new Map();
    entries.set(database, byId);
  }
  const places = byId;
  const known = places.get(sessionId);
  if (known) return known;
  const created = createEntry(database, sessionId, {
    adopt: (entry) => {
      if (!places.has(sessionId)) places.set(sessionId, entry);
    },
    drop: (entry) => {
      if (places.get(sessionId) === entry) places.delete(sessionId);
    },
  });
  places.set(sessionId, created);
  return created;
}
