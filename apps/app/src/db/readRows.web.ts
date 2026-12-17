import { fillPlaceholders, type Query } from 'drizzle-orm';
import * as utils from 'drizzle-orm/utils';
import type { SQLiteBindParams, SQLiteStatement } from 'expo-sqlite';

import type { Select } from './readRows';

/** Drizzle's own mapping of raw values to a row; exported, but left out of its types. */
const { mapResultRow } = utils as unknown as {
  mapResultRow: (fields: unknown, row: unknown[], nullableJoins: unknown) => unknown;
};

/** The inside of a prepared Drizzle select that this reads. */
type Prepared = {
  stmt: SQLiteStatement;
  query: Query;
  fields: unknown;
  joinsNotNullableMap: unknown;
};

/**
 * Drizzle's driver only reads synchronously, and on web a synchronous read
 * fails above 1 MB: around 3,000 solves, enough for a session to show
 * nothing and for a backup not to export. So this runs the statement Drizzle
 * prepared through the asynchronous calls, which have no limit, and maps the
 * rows as Drizzle does.
 */
export async function readRows<Row>(select: Select<Row>): Promise<Row[]> {
  const prepared = (select as unknown as { prepare: () => unknown }).prepare() as Prepared;
  const { stmt, query, fields, joinsNotNullableMap } = prepared;
  try {
    const parameters = fillPlaceholders(query.params, {}) as SQLiteBindParams;
    const result = await stmt.executeForRawResultAsync(parameters);
    const rows = (await result.getAllAsync()) as unknown as unknown[][];
    return rows.map((row) => mapResultRow(fields, row, joinsNotNullableMap) as Row);
  } finally {
    await stmt.finalizeAsync();
  }
}
