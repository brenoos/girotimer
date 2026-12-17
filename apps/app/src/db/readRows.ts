/** Anything awaited for its rows: a Drizzle select. */
export type Select<Row> = PromiseLike<Row[]>;

/** Runs a select and returns its rows. Web has its own way (readRows.web.ts). */
export async function readRows<Row>(select: Select<Row>): Promise<Row[]> {
  return select;
}
