import { getTableColumns } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

import type { DrillKind } from '@/core/drills/types';
import type { Penalty } from '@/core/format/time';
import type { SyncKind } from '@/core/sync/types';
import type { StickerColor } from '@/ui/tokens';

/**
 * Every row has a UUID and `updated_at`, so devices can be merged without
 * rewriting ids. Times are stored in milliseconds, without penalty.
 */

const timestamps = {
  createdAt: integer('created_at', { mode: 'number' })
    .notNull()
    .$defaultFn(() => Date.now()),
  updatedAt: integer('updated_at', { mode: 'number' })
    .notNull()
    .$defaultFn(() => Date.now())
    .$onUpdateFn(() => Date.now()),
};

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  /** WCA event id: '333', '222', '444', 'pyram', ... */
  puzzle: text('puzzle').notNull().default('333'),
  color: text('color').$type<StickerColor>().notNull().default('blue'),
  pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
  sort: integer('sort').notNull().default(0),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  ...timestamps,
});

export const solves = sqliteTable(
  'solves',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    timeMs: integer('time_ms').notNull(),
    penalty: text('penalty').$type<Penalty>().notNull().default('none'),
    scramble: text('scramble').notNull(),
    puzzle: text('puzzle').notNull(),
    comment: text('comment'),
    inspectionMs: integer('inspection_ms'),
    /** A smart cube's turns, their times and what they were: see `core/cube/moves`. */
    movesJson: text('moves_json'),
    ...timestamps,
  },
  (table) => [index('solves_session_created_idx').on(table.sessionId, table.createdAt)],
);

/** Timed tries of one thing to train (see `core/drills`). They belong to no session. */
export const drills = sqliteTable(
  'drills',
  {
    id: text('id').primaryKey(),
    kind: text('kind').$type<DrillKind>().notNull(),
    /** "F2L 9", "OLL 33", "PLL Aa"; null for the cross and the whole F2L. */
    case: text('case_name'),
    scramble: text('scramble').notNull(),
    timeMs: integer('time_ms').notNull(),
    recognitionMs: integer('recognition_ms'),
    turns: integer('turns'),
    shortest: integer('shortest'),
    ...timestamps,
  },
  (table) => [index('drills_kind_case_created_idx').on(table.kind, table.case, table.createdAt)],
);

/**
 * Rows changed since they were last sent to the account's server, one entry
 * per row. Filled by triggers on `sessions`, `solves` and `drills` (see the
 * migrations `0001_account_sync` and `0002_drills`), so every write is
 * caught, cascades included. A change replaces the row's entry with a new
 * `sequence`: an entry sent to the server is only cleared if the row didn't
 * change meanwhile.
 */
export const syncOutbox = sqliteTable(
  'sync_outbox',
  {
    sequence: integer('sequence').primaryKey({ autoIncrement: true }),
    kind: text('kind').$type<SyncKind>().notNull(),
    rowId: text('row_id').notNull(),
    changedAt: integer('changed_at').notNull(),
    deleted: integer('deleted', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [uniqueIndex('sync_outbox_row_idx').on(table.kind, table.rowId)],
);

/** One row (id 1): which account this device's data belongs to, and how far it has read. */
export const syncState = sqliteTable('sync_state', {
  id: integer('id').primaryKey(),
  /** The account the data was last synced with; kept after signing out. */
  accountId: text('account_id'),
  /**
   * This device's name on the account's server, new each time the data is
   * linked to an account. The server doesn't send back what this device sent.
   */
  deviceId: text('device_id'),
  /** The server revision this device has read up to. */
  revision: integer('revision').notNull().default(0),
  /**
   * The same, for drills. Behind `revision` when this device read the account
   * with a version of the app, or from a server, that doesn't know them.
   */
  drillsRevision: integer('drills_revision').notNull().default(0),
  /** True while changes from the server are written, so triggers skip them. */
  applying: integer('applying', { mode: 'boolean' }).notNull().default(false),
});

export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;
export type Solve = typeof solves.$inferSelect;
export type NewSolve = typeof solves.$inferInsert;

/**
 * A solve as lists read it: without its turns, some 2 KB each when it was made
 * with a smart cube, which only its own screen and the stages read.
 */
export const { movesJson: solveMovesColumn, ...listedSolve } = getTableColumns(solves);
export type ListedSolve = Omit<Solve, 'movesJson'>;
