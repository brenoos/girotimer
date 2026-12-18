import { fillPlaceholders, type Query } from 'drizzle-orm';
import * as utils from 'drizzle-orm/utils';
import type { SQLiteBindParams, SQLiteDatabase } from 'expo-sqlite';

import type { Select } from './readRows';

/** Drizzle's own mapping of raw values to a row; exported, but left out of its types. */
const { mapResultRow } = utils as unknown as {
  mapResultRow: (fields: unknown, row: unknown[], nullableJoins: unknown) => unknown;
};

/** What Drizzle hands its driver to prepare a select, and what it maps the rows with. */
type Described = { query: Query; fields: unknown; joinsNotNullableMap?: unknown };

/** The inside of a Drizzle select that this reads. */
type Inside = {
  session: { client: SQLiteDatabase };
  _prepare: (isOneTimeQuery: boolean) => Described;
};

/**
 * The SQL of a select, its fields and its joins, as Drizzle would prepare them,
 * without preparing anything: Drizzle's driver prepares synchronously, and on
 * web a synchronous call waits, with the page frozen, for the worker to finish
 * everything asked of it before (another query reading 100,000 solves).
 */
function describe(select: Select<unknown>): Described & { client: SQLiteDatabase } {
  const inside = select as unknown as Inside;
  const capture = {
    prepareQuery: (query: Query, fields: unknown) => ({ query, fields }),
    prepareOneTimeQuery: (query: Query, fields: unknown) => ({ query, fields }),
  };
  const described = Object.create(inside, { session: { value: capture } })._prepare(false);
  return { ...(described as Described), client: inside.session.client };
}

/**
 * Drizzle's driver only reads synchronously, and on web a synchronous read
 * fails above 1 MB: around 3,000 solves, enough for a session to show
 * nothing and for a backup not to export. A synchronous call also holds the
 * page until the worker is free. So this prepares and runs the select through
 * the asynchronous calls, which have no limit and leave the page free, and
 * maps the rows as Drizzle does.
 */
export async function readRows<Row>(select: Select<Row>): Promise<Row[]> {
  const { client, query, fields, joinsNotNullableMap } = describe(select);
  const statement = await client.prepareAsync(query.sql);
  try {
    const parameters = fillPlaceholders(query.params, {}) as SQLiteBindParams;
    const result = await statement.executeForRawResultAsync(parameters);
    const rows = (await result.getAllAsync()) as unknown as unknown[][];
    return rows.map((row) => mapResultRow(fields, row, joinsNotNullableMap) as Row);
  } finally {
    await statement.finalizeAsync();
  }
}
