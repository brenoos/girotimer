import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Call } from '../../apps/app/src/core/sync/requests';
import type { PulledPage, PushResult, SyncRow } from '../../apps/app/src/core/sync/types';

import {
  addDrills,
  asCaller,
  createDatabase,
  createUser,
  failureOf,
  type Failure,
} from './database';
import { callerOf } from './server';

/** The functions themselves, by the names of their parameters, as the API calls them. */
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

const row = (kind: SyncRow['kind'], id: string, stamp = 1_000, fields: object = {}): SyncRow => ({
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

const push = (device: string, since: number, changes: readonly unknown[]) =>
  call<PushResult>('sync_push', { device_id: device, since, changes });
/** As an app from before drills. */
const pullBefore = (device: string, since: number, after: string | null = null) =>
  call<PulledPage>('sync_pull', { device_id: device, since, after });
const pull = (
  device: string,
  since: number,
  kinds: unknown = ['session', 'solve', 'drill'],
  after: string | null = null,
) => call<PulledPage>('sync_pull', { device_id: device, since, after, kinds });

const ids = (page: PulledPage) => page.rows.map(({ id }) => id);
const failure = (work: Promise<unknown>): Promise<Failure | null> =>
  work.then(
    () => null,
    (error: unknown) => failureOf(error),
  );
const stored = async () =>
  (
    await database.query<{ total: number; revision: number }>(
      'select total, revision::integer from sync.accounts where account_id = $1',
      [account],
    )
  ).rows[0];

describe('an app from before drills', () => {
  const ANSWER = ['next', 'now', 'revision', 'rows'];

  it('never gets one, changed or deleted', async () => {
    await push('phone', 0, [row('drill', 'a'), row('solve', 'b'), row('session', 'c')]);
    await push('phone', 1, [row('drill', 'a', 2_000), gone('drill', 'd', 2_000)]);
    expect(ids(await pullBefore('web', 0))).toEqual(['c', 'b']);
    expect(await pullBefore('web', 1)).toMatchObject({ rows: [], revision: 2, next: null });
  });

  it('gets the very same answers as from the server it knows', async () => {
    const old = await createDatabase({ withDrills: false });
    const { id } = await createUser(old);
    const oldCall = callerOf(old, id);
    const both = async (name: string, parameters: object = {}) => {
      const [before, after] = [
        await oldCall<object>(name, parameters),
        await call(name, parameters),
      ];
      return [before, after].map((answer) => ({ ...(answer as object), now: 0 }));
    };
    const changes = [row('solve', 'b'), row('session', 'c'), gone('solve', 'd', 5)];
    for (const [name, parameters] of [
      ['sync_summary', {}],
      ['sync_pull', { device_id: 'web', since: 0, after: null }],
      ['sync_push', { device_id: 'phone', since: 0, changes }],
      ['sync_pull', { device_id: 'web', since: 0, after: null }],
      ['sync_pull', { device_id: 'web', since: 0 }],
      ['sync_pull', { device_id: 'web', since: 0, after: '[1,"solve","b"]' }],
      ['sync_pull', { device_id: 'phone', since: 0, after: null }],
      ['sync_summary', {}],
    ] as const) {
      const [before, after] = await both(name, parameters);
      expect(after).toEqual(before);
    }
    await old.close();
  }, 60_000);

  it('gets nothing new in an answer, even with drills in the account', async () => {
    await push('phone', 0, [row('drill', 'a'), row('solve', 'b')]);
    expect(Object.keys(await pullBefore('web', 0)).sort()).toEqual(ANSWER);
    expect(await call('sync_summary')).toEqual({ sessions: 0, solves: 1 });
  });

  it('gets full pages and goes on past the drills, however many there are in between', async () => {
    let revision = 0;
    const solves: string[] = [];
    for (let batch = 0; batch < 6; batch++) {
      const drills = Array.from({ length: 400 }, (_, index) => row('drill', `d-${batch}-${index}`));
      await push('phone', revision++, drills);
      const some = Array.from({ length: 200 }, (_, index) => row('solve', `s-${batch}-${index}`));
      await push('phone', revision++, some);
      solves.push(...some.map(({ id }) => id));
    }
    const found: string[] = [];
    const sizes: number[] = [];
    let after: string | null = null;
    do {
      const page: PulledPage = await pullBefore('web', 0, after);
      expect(page.revision).toBe(12);
      expect(page.rows.every(({ kind }) => kind === 'solve')).toBe(true);
      found.push(...ids(page));
      sizes.push(page.rows.length);
      after = page.next;
    } while (after !== null);
    expect(sizes).toEqual([500, 500, 200]);
    expect(new Set(found)).toEqual(new Set(solves));
    expect(found).toHaveLength(1_200);
  }, 60_000);

  it('gets full pages when the large rows are drills', async () => {
    const moves = 'x'.repeat(60_000);
    for (let batch = 0; batch < 2; batch++) {
      const large = Array.from({ length: 20 }, (_, index) =>
        row('drill', `${batch}-${index}`, 1, { moves }),
      );
      await push('phone', batch, large);
    }
    await push('phone', 2, [row('solve', 'one')]);
    expect(await pullBefore('web', 0)).toMatchObject({ rows: [{ id: 'one' }], next: null });
  });

  it('goes past a revision that has only drills', async () => {
    await push('phone', 0, [row('solve', 'one')]);
    await push('phone', 1, [row('drill', 'two')]);
    const { revision } = await pullBefore('web', 1);
    expect(revision).toBe(2);
    // And then its own push finds nothing in between.
    expect(await push('web', revision, [row('solve', 'three')])).toMatchObject({
      previousRevision: 2,
      revision: 3,
    });
  });

  it('is asked for no more than before', async () => {
    const { rows } = await database.query<{ name: string; defaults: number; total: number }>(
      `select proname as name, pronargs::integer as total, pronargdefaults::integer as defaults
       from pg_proc where proname in ('sync_pull', 'sync_push', 'sync_summary') order by 1`,
    );
    // One of each: two with the same name would make a call without `kinds` ambiguous.
    expect(rows).toEqual([
      { name: 'sync_pull', total: 4, defaults: 2 },
      { name: 'sync_push', total: 3, defaults: 0 },
      { name: 'sync_summary', total: 1, defaults: 1 },
    ]);
  });
});

describe('an app that asks for drills', () => {
  it('gets the kinds it asks for, and which of them the server knows', async () => {
    await push('phone', 0, [row('drill', 'a'), row('solve', 'b'), row('session', 'c')]);
    const everything = await pull('web', 0);
    expect(ids(everything).sort()).toEqual(['a', 'b', 'c']);
    expect([...everything.kinds!].sort()).toEqual(['drill', 'session', 'solve']);
    expect(await pull('web', 0, ['drill'])).toMatchObject({
      rows: [row('drill', 'a')],
      kinds: ['drill'],
    });
    expect(ids(await pull('web', 0, ['solve', 'session']))).toEqual(['c', 'b']);
  });

  it.each([
    ['a kind from the future', ['drill', 'lesson'], ['drill']],
    ['only a kind from the future', ['lesson'], []],
    ['nothing', [], []],
    ['a kind twice', ['drill', 'drill'], ['drill']],
    ['no kind among them', ['drill', null], ['drill']],
  ])('can ask for %s', async (_, kinds, known) => {
    await push('phone', 0, [row('drill', 'a'), row('solve', 'b')]);
    const page = await pull('web', 0, kinds);
    expect(page.kinds).toEqual(known);
    expect(ids(page)).toEqual(known.length ? ['a'] : []);
  });

  it('that says nothing about kinds is one from before', async () => {
    await push('phone', 0, [row('drill', 'a')]);
    const page = await pull('web', 0, null);
    expect(page.rows).toEqual([]);
    expect('kinds' in page).toBe(false);
    expect(await call('sync_summary', { kinds: null })).toEqual({ sessions: 0, solves: 0 });
  });

  it('cannot ask for too many', async () => {
    const kinds = Array.from({ length: 17 }, () => 'drill');
    const refused = { status: 400, code: 'invalidKinds' };
    expect(await failure(pull('web', 0, kinds))).toEqual(refused);
    expect(await failure(call('sync_summary', { kinds }))).toEqual(refused);
    expect(await failure(pull('web', 0, kinds.slice(1)))).toBeNull();
  });

  it('pages through drills only, past everything else', async () => {
    for (let batch = 0; batch < 3; batch++) {
      await push('phone', batch, [
        ...Array.from({ length: 250 }, (_, index) => row('drill', `${batch}-${index}`)),
        ...Array.from({ length: 250 }, (_, index) => row('solve', `${batch}-${index}`)),
      ]);
    }
    const first = await pull('web', 0, ['drill']);
    const second = await pull('web', 0, ['drill'], first.next);
    expect([first.rows.length, second.rows.length, second.next]).toEqual([500, 250, null]);
    expect(new Set([...ids(first), ...ids(second)]).size).toBe(750);
  });

  it('does not get its own', async () => {
    await push('phone', 0, [row('drill', 'a')]);
    expect((await pull('phone', 0)).rows).toEqual([]);
  });

  it('counts them', async () => {
    await push('phone', 0, [row('drill', 'a'), row('drill', 'b'), row('solve', 'c')]);
    await push('phone', 1, [gone('drill', 'b', 2_000)]);
    expect(await call('sync_summary', { kinds: ['drill'] })).toEqual({
      sessions: 0,
      solves: 1,
      drills: 1,
    });
    expect(await call('sync_summary', { kinds: ['solve'] })).toEqual({ sessions: 0, solves: 1 });
  });
});

describe('the rules, for drills too', () => {
  it('keeps the newest of two edits made without seeing each other', async () => {
    const from = async () => (await pull('tablet', 0)).rows[0]!.data!.from;
    await push('phone', 0, [row('drill', 'a', 2_000, { from: 'phone' })]);
    await push('web', 0, [row('drill', 'a', 1_000, { from: 'web' })]);
    expect(await from()).toBe('phone');
    await push('web', 0, [row('drill', 'a', 3_000, { from: 'web' })]);
    expect(await from()).toBe('web');
    // Seen before: taken even with an earlier stamp.
    await push('phone', 3, [row('drill', 'a', 500, { from: 'phone, after seeing it' })]);
    expect(await from()).toBe('phone, after seeing it');
  });

  it('remembers deletions without the data', async () => {
    await push('phone', 0, [row('drill', 'a')]);
    await push('phone', 1, [gone('drill', 'a', 2_000)]);
    expect((await pull('web', 0)).rows).toEqual([gone('drill', 'a', 2_000)]);
  });

  it('keeps a drill apart from a solve with the same id', async () => {
    await push('phone', 0, [
      row('drill', 'a', 1, { is: 'drill' }),
      row('solve', 'a', 1, { is: 'solve' }),
    ]);
    expect((await pull('web', 0)).rows.map(({ data }) => data!.is).sort()).toEqual([
      'drill',
      'solve',
    ]);
  });

  it('keeps accounts apart', async () => {
    const other = callerOf(database, (await createUser(database)).id);
    await push('phone', 0, [row('drill', 'a')]);
    const asked = { device_id: 'web', since: 0, kinds: ['drill'] };
    expect((await other<PulledPage>('sync_pull', asked)).rows).toEqual([]);
    expect(await other('sync_summary', { kinds: ['drill'] })).toMatchObject({ drills: 0 });
  });

  it('is closed to whoever is not signed in, or whose account was deleted', async () => {
    const statements = [
      "select public.sync_pull('web', 0, null, array['drill'])",
      "select public.sync_summary(array['drill'])",
      "select public.sync_push('web', 0, '[]')",
    ];
    for (const sql of statements) {
      expect(await failure(asCaller(database, null, sql))).toMatchObject({ status: 403 });
    }
    await database.query('delete from auth.users where id = $1', [account]);
    for (const sql of statements) {
      expect(await failure(asCaller(database, account, sql))).toMatchObject({ status: 401 });
    }
  });

  it("keeps the migration's own function out of reach", async () => {
    const sql = "select sync.asked(array['drill'])";
    expect(await failure(asCaller(database, account, sql))).toMatchObject({ status: 403 });
    expect(await failure(asCaller(database, null, sql))).toMatchObject({ status: 403 });
    const { rows } = await database.query<{ allowed: boolean }>(
      `select bool_or(has_function_privilege(role, 'sync.asked(text[])', 'execute')) as allowed
       from unnest(array['anon', 'authenticated']) as role`,
    );
    expect(rows).toEqual([{ allowed: false }]);
  });

  it('runs the functions as it did: whose rights they have and what they promise', async () => {
    const traits = async (source: PGlite) =>
      (
        await source.query(
          `select proname as name, prosecdef as definer, provolatile as volatile,
             coalesce(array_to_string(proconfig, ','), '') as settings, prorettype::regtype::text as answer
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'sync') and proname <> 'asked' order by 1`,
        )
      ).rows;
    const old = await createDatabase({ withDrills: false });
    expect(await traits(database)).toEqual(await traits(old));
    await old.close();
  }, 60_000);

  it.each([
    ['without data', { ...row('drill', 'a'), data: null }],
    ['with the data of another', { ...row('drill', 'a'), data: { id: 'b' } }],
    ['deleted with data', { ...row('drill', 'a'), deleted: true }],
    ['with a long id', row('drill', 'x'.repeat(129))],
    ['that is huge', row('drill', 'a', 1, { scramble: 'x'.repeat(64_000) })],
    ['of a kind that is spelled differently', { ...row('drill', 'a'), kind: 'drills' }],
  ])('refuses a drill %s, and what came with it', async (_, change) => {
    const refused = await failure(push('phone', 0, [row('solve', 'good'), change]));
    expect(refused).toEqual({ status: 400, code: 'invalidRow' });
    expect(await pull('web', 0)).toMatchObject({ rows: [], revision: 0 });
  });

  it('refuses the same drill twice, too many of them and too much at once', async () => {
    const twice = [row('drill', 'a', 1), row('drill', 'a', 2)];
    expect(await failure(push('phone', 0, twice))).toMatchObject({ code: 'repeatedRow' });
    const many = Array.from({ length: 501 }, (_, index) => row('drill', `${index}`));
    expect(await failure(push('phone', 0, many))).toMatchObject({ code: 'invalidRows' });
    expect(await failure(push('phone', 0, many.slice(1)))).toBeNull();
    const large = Array.from({ length: 40 }, (_, index) =>
      row('drill', `${index}`, 1, { scramble: 'x'.repeat(50_000) }),
    );
    expect(await failure(push('phone', 1, large))).toEqual({ status: 413, code: 'tooLarge' });
  });

  it('counts them in the most one account can store, together with the rest', async () => {
    await push('phone', 0, [row('drill', 'a'), row('solve', 'b')]);
    await push('phone', 1, [row('drill', 'a', 2_000)]);
    expect(await stored()).toEqual({ total: 2, revision: 2 });
    await database.query('update sync.accounts set total = 200000 where account_id = $1', [
      account,
    ]);
    const full = { status: 413, code: 'accountFull' };
    expect(await failure(push('phone', 2, [row('drill', 'c')]))).toEqual(full);
    expect(await failure(push('phone', 2, [row('solve', 'c')]))).toEqual(full);
    expect(await failure(push('phone', 2, [gone('drill', 'a', 3_000)]))).toBeNull();
  });

  it('deletes them with the account', async () => {
    await push('phone', 0, [row('drill', 'a')]);
    const { rows } = await database.query<{ email: string }>(
      'select email from auth.users where id = $1',
      [account],
    );
    await call('delete_account', { email: rows[0]!.email });
    const left = await database.query('select 1 from sync.rows where account_id = $1', [account]);
    expect(left.rows).toEqual([]);
  });
});

describe('the migration', () => {
  it('keeps everything that is stored', async () => {
    const old = await createDatabase({ withDrills: false });
    const { id } = await createUser(old);
    const oldCall = callerOf(old, id);
    const changes = [row('session', 'a'), row('solve', 'b'), gone('solve', 'c', 5)];
    await oldCall('sync_push', { device_id: 'phone', since: 0, changes });
    const refused = oldCall('sync_push', {
      device_id: 'x',
      since: 1,
      changes: [row('drill', 'd')],
    });
    expect(await failure(refused)).toEqual({ status: 400, code: 'invalidRow' });
    const read = async () =>
      Promise.all(
        ['select * from sync.rows order by kind, id', 'select * from sync.accounts'].map(
          async (sql) => (await old.query(sql)).rows,
        ),
      );
    const before = await read();
    expect(before[0]).toHaveLength(3);
    await addDrills(old);
    expect(await read()).toEqual(before);
    await old.close();
  }, 60_000);

  it('still lets only the three kinds into the table', async () => {
    const insert = (kind: string) =>
      database.query(
        "insert into sync.rows values ($1, $2, 'x', 1, true, null, 'device', 1) returning kind",
        [account, kind],
      );
    expect(await failure(insert('user'))).not.toBeNull();
    for (const kind of ['session', 'solve', 'drill'])
      expect(await failure(insert(kind))).toBeNull();
  });
});
