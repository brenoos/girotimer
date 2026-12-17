import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Call } from '../../apps/app/src/core/sync/requests';
import { createDevice } from '../../apps/app/src/core/sync/testDevice';
import type { PulledPage, PushResult, SyncRow } from '../../apps/app/src/core/sync/types';

import { addQuota, createDatabase, createUser, failureOf, type Failure } from './database';
import { callerOf, createServer, createServerBeforeDrills } from './server';

/** How much an account stores and how often it saves (migration `quota`). */
const MOST_BYTES = 100_000_000;
const MOST_ROWS = 200_000;
const PUSH_MS = 5_000;
const PUSHES_IN_A_ROW = 300;

let database: PGlite;
let account: string;
let call: Call;

beforeAll(async () => {
  database = await createDatabase();
}, 60_000);
afterAll(() => database.close());
beforeEach(async () => {
  const { id } = await createUser(database);
  account = id;
  call = callerOf(database, id);
});

/** Of the kind given, so a session or a solve also fits an app from before drills. */
const row = <Kind extends SyncRow['kind']>(
  kind: Kind,
  id: string,
  stamp = 1_000,
  fields: object = {},
): SyncRow & { kind: Kind } => ({
  kind,
  id,
  stamp,
  deleted: false,
  data: { id, timeMs: 1_000, ...fields },
});
const gone = (kind: SyncRow['kind'], id: string, stamp: number): SyncRow => ({
  kind,
  id,
  stamp,
  deleted: true,
  data: null,
});

/** As the app calls it today and as one from before drills: sync_push never changed. */
const push = (device: string, since: number, changes: readonly unknown[]) =>
  call<PushResult>('sync_push', { device_id: device, since, changes });
const pull = (device: string, since: number) =>
  call<PulledPage>('sync_pull', { device_id: device, since, after: null });

const failure = (work: Promise<unknown>): Promise<Failure | null> =>
  work.then(
    () => null,
    (error: unknown) => failureOf(error),
  );
const full = { status: 413, code: 'accountFull' };
const tooMany = { status: 429, code: 'tooMany' };

type Account = { total: number; revision: number; bytes: number; ahead: number };

/** What the account keeps of itself; `ahead` is how far its pushes reach past now, in ms. */
async function stored(database: PGlite, id = account): Promise<Account | undefined> {
  const { rows } = await database.query<Account>(
    `select total, revision::integer, bytes::integer,
       greatest(busy_until - sync.clock(), 0)::integer as ahead
     from sync.accounts where account_id = $1`,
    [id],
  );
  return rows[0];
}

/** What the account's rows take, counted again from nothing. */
async function measured(database: PGlite, id = account) {
  const { rows } = await database.query<{ bytes: number }>(
    `select coalesce(sum(octet_length(data::text)), 0)::integer as bytes
     from sync.rows where account_id = $1`,
    [id],
  );
  return rows[0]!.bytes;
}

const set = (assignments: string) =>
  database.query(`update sync.accounts set ${assignments} where account_id = $1`, [account]);

describe('the bytes of an account', () => {
  it('follow every push: new rows, larger, smaller and deleted', async () => {
    await push('phone', 0, [
      row('session', 'a'),
      row('solve', 'b', 1_000, { moves: 'x'.repeat(2_000) }),
      row('drill', 'c'),
    ]);
    expect((await stored(database))?.bytes).toBe(await measured(database));
    const before = (await stored(database))!.bytes;

    await push('phone', 1, [row('solve', 'b', 2_000)]);
    const smaller = (await stored(database))!.bytes;
    expect(smaller).toBe(await measured(database));
    expect(before - smaller).toBeGreaterThan(2_000);

    await push('phone', 2, [row('drill', 'c', 2_000, { comment: 'y'.repeat(500) })]);
    expect((await stored(database))?.bytes).toBe(await measured(database));

    await push('phone', 3, [gone('session', 'a', 3_000), gone('drill', 'c', 3_000)]);
    expect((await stored(database))?.bytes).toBe(await measured(database));
    await push('phone', 4, [gone('solve', 'b', 3_000)]);
    // Deleted rows stay, for the other devices, but take nothing.
    expect(await stored(database)).toMatchObject({ total: 3, bytes: 0 });
  });

  it("don't change with a row that wasn't saved", async () => {
    await push('phone', 0, [row('solve', 'a', 5_000)]);
    const before = await stored(database);
    // Another device, with an older change it hadn't seen: the newer one stays.
    await push('web', 0, [row('solve', 'a', 4_000, { comment: 'z'.repeat(5_000) })]);
    expect(await stored(database)).toMatchObject({ bytes: before!.bytes, total: before!.total });
    expect((await stored(database))?.bytes).toBe(await measured(database));
  });

  it('are kept apart for each account', async () => {
    const them = await createUser(database);
    await callerOf(database, them.id)<PushResult>('sync_push', {
      device_id: 'phone',
      since: 0,
      changes: [row('solve', 'a', 1_000, { moves: 'x'.repeat(10_000) })],
    });
    await push('phone', 0, [row('solve', 'a')]);
    expect((await stored(database))?.bytes).toBe(await measured(database));
    expect((await stored(database, them.id))?.bytes).toBe(await measured(database, them.id));
    expect((await stored(database, them.id))!.bytes).toBeGreaterThan(10_000);
  });
});

describe('a full account', () => {
  it('refuses what makes it grow past 100 MB, and saves nothing of it', async () => {
    await push('phone', 0, [row('solve', 'a'), row('solve', 'b')]);
    await set(`bytes = ${MOST_BYTES - 50}`);
    const larger = row('solve', 'a', 2_000, { comment: 'x'.repeat(100) });
    expect(await failure(push('phone', 1, [larger]))).toEqual(full);
    const another = row('solve', 'c', 1_000, { comment: 'x'.repeat(100) });
    expect(await failure(push('phone', 1, [another]))).toEqual(full);
    expect(await stored(database)).toMatchObject({ bytes: MOST_BYTES - 50, total: 2, revision: 1 });
    expect((await pull('web', 0)).rows.map(({ id }) => id)).toEqual(['a', 'b']);
    // Up to the last byte.
    const fits = row('solve', 'a', 2_000, { comment: 'x'.repeat(30) });
    expect(await failure(push('phone', 1, [fits]))).toBeNull();
    expect((await stored(database))!.bytes).toBeLessThanOrEqual(MOST_BYTES);
  });

  it('still takes edits that keep its size, smaller rows and deletions', async () => {
    await push('phone', 0, [
      row('solve', 'a', 1_000, { moves: 'x'.repeat(3_000) }),
      row('solve', 'b'),
      row('solve', 'c'),
    ]);
    // Over the limit, as an account that already was when the quota came.
    await set(`bytes = bytes + ${MOST_BYTES}`);
    expect(await failure(push('phone', 1, [row('solve', 'b', 2_000)]))).toBeNull();
    expect(await failure(push('phone', 2, [row('solve', 'a', 2_000)]))).toBeNull();
    expect(await failure(push('phone', 3, [gone('solve', 'c', 3_000)]))).toBeNull();
    expect(await failure(push('phone', 4, [row('solve', 'd')]))).toEqual(full);
    // A new row goes with a deletion that frees more than it takes.
    const together = [row('solve', 'd'), gone('solve', 'a', 4_000)];
    expect(await failure(push('phone', 4, together))).toBeNull();
    expect((await stored(database))!.bytes - MOST_BYTES).toBe(await measured(database));
  });

  it('is freed by deleting', async () => {
    const large = Array.from({ length: 20 }, (_, index) =>
      row('solve', `large-${index}`, 1_000, { moves: 'x'.repeat(50_000) }),
    );
    await push('phone', 0, large);
    const bytes = (await stored(database))!.bytes;
    await set(`bytes = bytes + ${MOST_BYTES - bytes}`);
    expect(await failure(push('phone', 1, [row('solve', 'new')]))).toEqual(full);
    await push('phone', 1, [gone('solve', 'large-0', 2_000)]);
    expect(await failure(push('phone', 2, [row('solve', 'new')]))).toBeNull();
  });

  it('still stops at 200,000 rows, deleted ones included', async () => {
    await push('phone', 0, [row('solve', 'a')]);
    await set(`total = ${MOST_ROWS - 1}`);
    expect(await failure(push('phone', 1, [gone('solve', 'b', 2_000)]))).toBeNull();
    expect(await failure(push('phone', 2, [row('solve', 'c')]))).toEqual(full);
    expect(await failure(push('phone', 2, [row('solve', 'a', 2_000)]))).toBeNull();
  });
});

describe('how often an account saves', () => {
  it(`takes ${PUSHES_IN_A_ROW} pushes in a row, then refuses and saves nothing`, async () => {
    for (let index = 0; index < PUSHES_IN_A_ROW; index++) {
      await push('phone', index, [row('solve', `${index}`)]);
    }
    const before = await stored(database);
    expect(before?.revision).toBe(PUSHES_IN_A_ROW);
    expect(await failure(push('phone', PUSHES_IN_A_ROW, [row('solve', 'late')]))).toEqual(tooMany);
    const after = await stored(database);
    expect(after).toMatchObject({ revision: before!.revision, total: before!.total });
    expect(after!.ahead).toBeLessThanOrEqual(before!.ahead);
    expect((await pull('web', PUSHES_IN_A_ROW - 1)).rows.map(({ id }) => id)).toEqual(['299']);
  }, 60_000);

  it('takes one push every five seconds after that', async () => {
    await push('phone', 0, [row('solve', 'a')]);
    await set(`busy_until = sync.clock() + ${PUSHES_IN_A_ROW * PUSH_MS}`);
    expect(await failure(push('phone', 1, [row('solve', 'b')]))).toEqual(tooMany);
    // Five seconds later.
    await set(`busy_until = busy_until - ${PUSH_MS}`);
    expect(await failure(push('phone', 1, [row('solve', 'b')]))).toBeNull();
    expect(await failure(push('phone', 2, [row('solve', 'c')]))).toEqual(tooMany);
  });

  it('counts the pushes of every device of the account, and of no other', async () => {
    await push('phone', 0, [row('solve', 'a')]);
    await set(`busy_until = sync.clock() + ${PUSHES_IN_A_ROW * PUSH_MS}`);
    expect(await failure(push('web', 1, [row('solve', 'b')]))).toEqual(tooMany);
    const them = await createUser(database);
    const theirs = callerOf(database, them.id)<PushResult>('sync_push', {
      device_id: 'phone',
      since: 0,
      changes: [row('solve', 'a')],
    });
    expect(await failure(theirs)).toBeNull();
  });

  it('forgets an old burst: an account that rested has all its pushes again', async () => {
    await push('phone', 0, [row('solve', 'a')]);
    await set('busy_until = sync.clock() - 3600000');
    await push('phone', 1, [row('solve', 'b')]);
    const { ahead } = (await stored(database))!;
    expect(ahead).toBeGreaterThan(0);
    expect(ahead).toBeLessThanOrEqual(PUSH_MS);
  });

  it('leaves reading alone', async () => {
    await push('phone', 0, [row('solve', 'a')]);
    await set(`busy_until = sync.clock() + ${PUSHES_IN_A_ROW * PUSH_MS}`);
    expect((await pull('web', 0)).rows).toHaveLength(1);
    const summary = await call<{ solves: number }>('sync_summary', { kinds: ['drill'] });
    expect(summary.solves).toBe(1);
  });
});

describe('the app', () => {
  it('sends the rest at its next sync when it is told to wait, losing nothing', async () => {
    const clock = { time: Date.now() - 3_600_000 };
    const server = createServer(database, account, clock);
    const phone = createDevice('phone', server, clock);
    const web = createDevice('web', server, clock);
    phone.addSession('main');
    for (let index = 0; index < 2_000; index++) phone.addSolve(`solve-${index}`, 'main', index);
    phone.signIn();
    web.signIn();
    web.addSession('web');
    await web.sync();
    // Room for two more pushes of 400 rows: the first sync stops in the middle.
    await set(`busy_until = sync.clock() + ${(PUSHES_IN_A_ROW - 2) * PUSH_MS}`);
    expect(failureOf(await phone.sync().catch((error: unknown) => error))).toEqual(tooMany);
    expect(phone.store.pendingCount()).toBeGreaterThan(0);
    expect(phone.store.pendingCount()).toBeLessThan(2_001);
    await set('busy_until = sync.clock()');
    await phone.sync();
    expect(phone.store.pendingCount()).toBe(0);
    await web.sync();
    expect(web.everything()).toEqual(phone.everything());
  }, 60_000);

  it('frees a full account with what was deleted, even behind new times', async () => {
    const clock = { time: Date.now() - 3_600_000 };
    const server = createServer(database, account, clock);
    const phone = createDevice('phone', server, clock);
    const web = createDevice('web', server, clock);
    phone.addSession('old');
    phone.addSession('main');
    for (let index = 0; index < 500; index++) phone.addSolve(`old-${index}`, 'old');
    phone.signIn();
    web.signIn();
    await phone.sync();
    await set(`bytes = ${MOST_BYTES}`);
    for (let index = 0; index < 450; index++) phone.addSolve(`new-${index}`, 'main');
    phone.change("DELETE FROM sessions WHERE id = 'old'");
    expect(await phone.sync()).toBe(true);
    expect(phone.store.pendingCount()).toBe(0);
    expect((await stored(database))!.bytes).toBeLessThanOrEqual(MOST_BYTES);
    await web.sync();
    expect(web.everything()).toEqual(phone.everything());
  }, 60_000);

  it('from before drills gets the same limits, in the same words', async () => {
    const clock = { time: Date.now() };
    const before = createServerBeforeDrills(database, account, clock);
    const caller = { deviceId: 'old', revision: 0 };
    await before.push(caller, [row('solve', 'a'), row('session', 'b')]);
    expect((await stored(database))?.bytes).toBe(await measured(database));
    await set(`bytes = ${MOST_BYTES}`);
    expect(
      failureOf(await before.push(caller, [row('solve', 'c')]).catch((error) => error)),
    ).toEqual(full);
    await set(`bytes = 0, busy_until = sync.clock() + ${PUSHES_IN_A_ROW * PUSH_MS}`);
    expect(
      failureOf(await before.push(caller, [row('solve', 'c')]).catch((error) => error)),
    ).toEqual(tooMany);
    // Its pull answers as it always did.
    const page = await before.pull({ deviceId: 'other', revision: 0 }, null);
    expect(Object.keys(page).sort()).toEqual(['next', 'now', 'revision', 'rows']);
    expect(await before.summary()).toEqual({ sessions: 1, solves: 1, revision: 1 });
  });
});

describe('the migration', () => {
  it('counts what every account already had, and keeps everything else', async () => {
    const old = await createDatabase({ withQuota: false });
    const someone = await createUser(old);
    const nobody = await createUser(old);
    const oldCall = callerOf(old, someone.id);
    await oldCall('sync_push', {
      device_id: 'phone',
      since: 0,
      changes: [
        row('session', 'a'),
        row('solve', 'b', 1_000, { moves: 'x'.repeat(5_000) }),
        row('drill', 'c'),
        gone('solve', 'd', 5),
      ],
    });
    await oldCall('sync_push', { device_id: 'phone', since: 1, changes: [row('drill', 'c', 2)] });
    // An account that only ever pushed nothing.
    await callerOf(old, nobody.id)('sync_push', { device_id: 'phone', since: 0, changes: [] });
    const read = async () =>
      Promise.all([
        old.query('select * from sync.rows order by account_id, kind, id'),
        old.query('select account_id, revision, total from sync.accounts order by account_id'),
      ]).then((results) => results.map(({ rows }) => rows));
    const before = await read();
    await addQuota(old);
    expect(await read()).toEqual(before);
    expect(await stored(old, someone.id)).toMatchObject({ total: 4, revision: 2, ahead: 0 });
    expect((await stored(old, someone.id))?.bytes).toBe(await measured(old, someone.id));
    expect((await stored(old, someone.id))!.bytes).toBeGreaterThan(5_000);
    expect(await stored(old, nobody.id)).toMatchObject({ bytes: 0, ahead: 0 });
    await old.close();
  }, 60_000);
});
