import {
  SYNC_KINDS,
  type AccountContents,
  type PulledPage,
  type PushResult,
  type SyncServer,
} from './types';

/** Calls one of the server's functions, by the names of its parameters. */
export type Call = <Answer>(name: string, parameters?: object) => Promise<Answer>;

/** The server has no function with this name and these parameters. */
export class MissingFunctionError extends Error {}

/**
 * The server refused to let the account grow (supabase/migrations: too many
 * rows or bytes). Known by the code it answers, whoever carries it.
 */
export const isAccountFull = (error: unknown): boolean =>
  error instanceof Error && error.message === 'accountFull';

/** How long a server that doesn't know drills is left without being asked again. */
export const ASK_AGAIN_MS = 10 * 60_000;

/**
 * The requests of the sync, as functions of supabase/migrations. Drills came
 * later, with a parameter `kinds` that an older server doesn't have: it
 * answers that there is no such function, and then it is asked the way it
 * knows, so sessions and solves go on as always. It is asked again every so
 * often, to notice when it learns.
 */
export function createSyncServer(call: Call, now: () => number) {
  /** When the server said it doesn't have `kinds`. */
  let refusedAt: number | null = null;

  const tooSoon = () => {
    if (refusedAt === null) return false;
    const elapsed = now() - refusedAt;
    // A clock set back would otherwise wait for it to catch up.
    return elapsed >= 0 && elapsed < ASK_AGAIN_MS;
  };

  /** With `kinds`; without it when the server doesn't know the parameter. */
  const ask = async <Answer>(
    name: string,
    parameters: object,
    kinds: readonly string[],
  ): Promise<Answer> => {
    if (!tooSoon()) {
      try {
        const answer = await call<Answer>(name, { ...parameters, kinds });
        refusedAt = null;
        return answer;
      } catch (error) {
        if (!(error instanceof MissingFunctionError)) throw error;
        refusedAt = now();
      }
    }
    return call<Answer>(name, parameters);
  };

  const server: SyncServer & { summary: () => Promise<AccountContents> } = {
    pull: ({ deviceId, revision }, after, kinds) =>
      ask<PulledPage>('sync_pull', { device_id: deviceId, since: revision, after }, kinds),

    push: ({ deviceId, revision }, changes) =>
      call<PushResult>('sync_push', { device_id: deviceId, since: revision, changes }),

    /** What the account has. The revision is read first: a change in between only makes it old. */
    summary: async () => {
      const nothing = { deviceId: 'summary', revision: Number.MAX_SAFE_INTEGER };
      const { revision } = await server.pull(nothing, null, SYNC_KINDS);
      const counts = await ask<{ sessions: number; solves: number; drills?: number }>(
        'sync_summary',
        {},
        SYNC_KINDS,
      );
      return {
        sessions: counts.sessions,
        solves: counts.solves,
        drills: counts.drills ?? 0,
        revision,
      };
    },
  };
  return server;
}
