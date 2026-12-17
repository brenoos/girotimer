import { addDatabaseChangeListener } from 'expo-sqlite';
import { useEffect, useState } from 'react';

/** Changes closer together than this (an import, a batch move) count once. */
const SETTLE_MS = 120;

/**
 * A number that goes up whenever `tableName` changes. Drizzle's
 * `useLiveQuery` only listens to the table a query selects from, so a query
 * that joins another table passes this as a dependency to re-run when that
 * one changes too.
 */
export function useTableVersion(tableName: string): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const subscription = addDatabaseChangeListener((event) => {
      if (event.tableName !== tableName || timer) return;
      timer = setTimeout(() => {
        timer = null;
        setVersion((previous) => previous + 1);
      }, SETTLE_MS);
    });
    return () => {
      subscription.remove();
      if (timer) clearTimeout(timer);
    };
  }, [tableName]);
  return version;
}
