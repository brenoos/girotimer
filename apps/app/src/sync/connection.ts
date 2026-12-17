import type { SqlConnection, SqlValue } from '@/core/sync/types';
import type { Database } from '@/db/client';

/** The app's database as the sync store uses it: synchronous and in plain SQL. */
export function createConnection(database: Database): SqlConnection {
  const { $client } = database;
  return {
    run: (sql, parameters: SqlValue[] = []) => {
      $client.runSync(sql, parameters);
    },
    all: <Row>(sql: string, parameters: SqlValue[] = []) =>
      $client.getAllSync<Row>(sql, parameters),
    transaction: (work) => $client.withTransactionSync(work),
  };
}
