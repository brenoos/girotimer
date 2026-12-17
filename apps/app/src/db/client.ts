import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseAsync } from 'expo-sqlite';
import { Platform } from 'react-native';

import { keepTrying } from '@/core/keepTrying';

import * as schema from './schema';

export const DATABASE_NAME = 'giro.db';

/**
 * On web only one page at a time holds the database's files, and a page left
 * for another is kept frozen by the browser (for the back button), files and
 * all. Coming back fails at first, but that failure makes the browser drop the
 * frozen page, so the next try works. Another tab open for real keeps failing:
 * about a second later the app says so.
 */
const PAUSES_MS = Platform.OS === 'web' ? [100, 200, 300, 400] : [];

async function open() {
  // Async open works on every platform; on web the sync API is only usable
  // after the SQLite worker has loaded. `enableChangeListener` lets
  // `useLiveQuery` re-run when tables change.
  const expoDatabase = await keepTrying(
    () => openDatabaseAsync(DATABASE_NAME, { enableChangeListener: true }),
    PAUSES_MS,
  );
  await expoDatabase.execAsync('PRAGMA foreign_keys = ON;');
  return drizzle(expoDatabase, { schema });
}

export type Database = Awaited<ReturnType<typeof open>>;

let opening: Promise<Database> | null = null;

/** Opens the database once and returns the same instance afterwards. */
export function openDatabase(): Promise<Database> {
  opening ??= open();
  return opening;
}
