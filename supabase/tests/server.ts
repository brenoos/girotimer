import type { PGlite } from '@electric-sql/pglite';

import {
  createSyncServer,
  MissingFunctionError,
  type Call,
} from '../../apps/app/src/core/sync/requests';
import type { Clock } from '../../apps/app/src/core/sync/testDevice';
import type { PulledPage, PushResult } from '../../apps/app/src/core/sync/types';

import type * as beforeDrills from './beforeDrills/types';
import { asCaller, failureOf } from './database';

/**
 * Calls a function of the server as the app does through Supabase's API: by
 * the names of its parameters, and a 404 when there is none with them.
 */
export function callerOf(database: PGlite, account: string): Call {
  return async <Answer>(name: string, parameters: object = {}) => {
    const given = Object.keys(parameters).map((key, index) => `${key} => $${index + 1}`);
    const values = Object.entries(parameters).map(([key, value]: [string, unknown]) =>
      key === 'changes' ? JSON.stringify(value) : value,
    );
    try {
      const sql = `select public.${name}(${given.join(', ')}) as answer`;
      const [row] = await asCaller<{ answer: Answer }>(database, account, sql, values);
      return row!.answer;
    } catch (error) {
      if (failureOf(error).status === 404) throw new MissingFunctionError(name);
      throw error;
    }
  };
}

/** The account's server as the app sees it, with the clock moved by hand. */
export function createServer(database: PGlite, account: string, clock: Clock) {
  const server = createSyncServer(callerOf(database, account), () => clock.time);
  return {
    ...server,
    pull: async (...request: Parameters<typeof server.pull>) => ({
      ...(await server.pull(...request)),
      now: clock.time,
    }),
    push: async (...request: Parameters<typeof server.push>) => ({
      ...(await server.push(...request)),
      now: clock.time,
    }),
  };
}

/** The same, as an app from before drills calls it. Keeps every row it was given. */
export function createServerBeforeDrills(database: PGlite, account: string, clock: Clock) {
  const call = callerOf(database, account);
  const given: { kind: string; id: string }[] = [];
  const server: beforeDrills.SyncServer = {
    pull: async ({ deviceId, revision }, after) => {
      const page = await call<PulledPage>('sync_pull', {
        device_id: deviceId,
        since: revision,
        after,
      });
      given.push(...page.rows);
      return { ...(page as beforeDrills.PulledPage), now: clock.time };
    },
    push: async ({ deviceId, revision }, changes) => ({
      ...(await call<PushResult>('sync_push', { device_id: deviceId, since: revision, changes })),
      now: clock.time,
    }),
  };
  return {
    ...server,
    given,
    summary: async () => {
      const nothing = { deviceId: 'summary', revision: Number.MAX_SAFE_INTEGER };
      const { revision } = await server.pull(nothing, null);
      const counts = await call<{ sessions: number; solves: number }>('sync_summary');
      return { ...counts, revision };
    },
  };
}
