import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { useLiveQuery as DrizzleLiveQuery } from 'drizzle-orm/expo-sqlite';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { suspectLoss } from './guard';
import { readRows, type Select } from './readRows';

/** Changes closer together than this are read once. */
const SETTLE_MS = 16;

type Result<Row> = { data: Row[]; error: Error | undefined; updatedAt: Date | undefined };

const EMPTY: Result<unknown> = { data: [], error: undefined, updatedAt: undefined };

/**
 * The last rows of each query, while its tables don't change: a screen that comes
 * back (the timer after training, a tab of the desk) starts from them instead of
 * from nothing, so it never shows 0.00 or an empty list for a moment. Any change to
 * a table the query names drops them.
 */
const kept = new Map<string, { sql: string; result: Result<unknown> }>();
const MOST_KEPT = 64;
/** Grows with every change to the database: a read that saw one isn't kept. */
let changes = 0;
let watching = false;

function keyOf(query: unknown): { key: string; sql: string } {
  const { sql, params } = (query as { toSQL: () => { sql: string; params: unknown[] } }).toSQL();
  return { key: `${sql}\n${JSON.stringify(params)}`, sql };
}

function keep(key: string, sql: string, result: Result<unknown>) {
  if (!watching) {
    watching = true;
    addDatabaseChangeListener(({ tableName }) => {
      changes += 1;
      for (const [each, { sql: text }] of kept) {
        if (text.includes(`"${tableName}"`)) kept.delete(each);
      }
    });
  }
  kept.delete(key);
  kept.set(key, { sql, result });
  if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!);
}

/**
 * Drizzle's `useLiveQuery`, for changes that come by the thousand (an import,
 * the first sync): Drizzle reads everything again for each changed row, which
 * froze the app for seconds. Here the changes that arrive together are read
 * once, and a slow read waits as long as it took before the next one. Like
 * Drizzle's, it only watches the table it selects `from`.
 */
export const useLiveQuery = ((query: unknown, dependencies: readonly unknown[] = []) => {
  const { key, sql } = keyOf(query);
  const [state, setState] = useState(() => ({ key, result: kept.get(key)?.result ?? EMPTY }));
  // Another query now: its rows at once when they are known, or those of before until read.
  const known = state.key === key ? undefined : kept.get(key);
  if (known) setState({ key, result: known.result });
  const result = known ? known.result : state.result;
  const setResult = (next: (previous: Result<unknown>) => Result<unknown>) =>
    setState((previous) => ({ key, result: next(previous.result) }));

  useEffect(() => {
    const { table } = (query as { config: { table: SQLiteTable } }).config;
    const { name } = getTableConfig(table);
    let listening = true;
    let reading = false;
    let changed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const read = async () => {
      reading = true;
      changed = false;
      const startedAt = performance.now();
      const seen = changes;
      try {
        const data = await readRows(query as Select<unknown>);
        const fresh = { data, error: undefined, updatedAt: new Date() };
        if (seen === changes) keep(key, sql, fresh);
        if (listening) setResult(() => fresh);
      } catch (failure) {
        if (!listening) return;
        const error = failure instanceof Error ? failure : new Error(String(failure));
        console.warn(`Reading ${name} failed:`, error);
        suspectLoss();
        setResult((previous) => ({ ...previous, error }));
      } finally {
        reading = false;
      }
      if (changed && listening) schedule(performance.now() - startedAt);
    };

    const schedule = (wait = 0) => {
      timer ??= setTimeout(
        () => {
          timer = null;
          void read();
        },
        Math.max(SETTLE_MS, wait),
      );
    };

    void read();
    const subscription = addDatabaseChangeListener((event) => {
      if (event.tableName !== name) return;
      if (reading) changed = true;
      else schedule();
    });
    return () => {
      listening = false;
      subscription.remove();
      if (timer) clearTimeout(timer);
    };
    // The query is rebuilt on every render; the dependencies say when it differs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies);

  return result;
}) as typeof DrizzleLiveQuery;
