import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { PulledPage, PushResult, SyncRow } from '../../apps/app/src/core/sync/types';

import { asCaller, createDatabase, createUser, failureOf, type Failure } from './database';

let database: PGlite;
let me: { id: string; email: string };
beforeAll(async () => {
  database = await createDatabase();
}, 60_000);
afterAll(() => database.close());
beforeEach(async () => {
  me = await createUser(database);
});

const row = (id: string, stamp: number, fields: Record<string, unknown> = {}): SyncRow => ({
  kind: 'solve',
  id,
  stamp,
  deleted: false,
  data: { id, timeMs: 10_000, ...fields },
});

const gone = (id: string, stamp: number): SyncRow => ({
  kind: 'solve',
  id,
  stamp,
  deleted: true,
  data: null,
});

async function push(account: string | null, device: string, since: number, rows: unknown) {
  const [answer] = await asCaller<{ answer: PushResult }>(
    database,
    account,
    'select public.sync_push($1, $2, $3) as answer',
    [device, since, JSON.stringify(rows)],
  );
  return answer!.answer;
}

async function pull(account: string | null, device: string, since: number, after?: string | null) {
  const [answer] = await asCaller<{ answer: PulledPage }>(
    database,
    account,
    'select public.sync_pull($1, $2, $3) as answer',
    [device, since, after ?? null],
  );
  return answer!.answer;
}

async function summary(account: string | null) {
  const [answer] = await asCaller<{ answer: { sessions: number; solves: number } }>(
    database,
    account,
    'select public.sync_summary() as answer',
  );
  return answer!.answer;
}

const failure = (work: Promise<unknown>): Promise<Failure | null> =>
  work.then(
    () => null,
    (error: unknown) => failureOf(error),
  );

describe('who can do what', () => {
  it('refuses whoever is not signed in', async () => {
    for (const work of [
      push(null, 'phone', 0, []),
      pull(null, 'phone', 0),
      summary(null),
      asCaller(database, null, "select public.delete_account('x')"),
    ]) {
      expect(await failure(work)).toMatchObject({ status: 403 });
    }
  });

  it.each([
    'select * from sync.rows',
    'select * from sync.accounts',
    "insert into sync.rows values (gen_random_uuid(), 'solve', 'x', 1, true, null, 'd', 1)",
    'update sync.rows set stamp = 0',
    'delete from sync.rows',
    'truncate sync.rows',
    'select sync.caller()',
    'select sync.clock()',
    'select sync.remove_unconfirmed_accounts()',
    'delete from auth.users',
    'select * from auth.users',
    'create table sync.mine (id text)',
  ])('keeps the tables out of reach, signed in or not: %s', async (sql) => {
    expect(await failure(asCaller(database, me.id, sql))).toMatchObject({ status: 403 });
    expect(await failure(asCaller(database, null, sql))).toMatchObject({ status: 403 });
  });

  it('opens these functions and nothing else', async () => {
    const { rows } = await database.query<{ name: string; role: string }>(
      `select p.proname as name, r.rolname as role
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       cross join pg_roles r
       where n.nspname in ('public', 'sync') and r.rolname in ('anon', 'authenticated')
         and has_function_privilege(r.oid, p.oid, 'execute')
       order by 1, 2`,
    );
    expect(rows).toEqual(
      ['delete_account', 'sync_pull', 'sync_push', 'sync_summary'].map((name) => ({
        name,
        role: 'authenticated',
      })),
    );
  });

  it('closes the schema itself, not only what is in it', async () => {
    const { rows } = await database.query<{ allowed: boolean }>(
      `select bool_or(has_schema_privilege(role, 'sync', 'usage, create')) as allowed
       from unnest(array['anon', 'authenticated']) as role`,
    );
    expect(rows).toEqual([{ allowed: false }]);
  });

  it('runs every function with a fixed search path, so nobody can slip tables under it', async () => {
    const { rows } = await database.query<{ name: string }>(
      `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'sync')
         and not coalesce(p.proconfig, '{}') @> array['search_path=""']`,
    );
    expect(rows).toEqual([]);
  });

  it('keeps row level security on', async () => {
    const { rows } = await database.query<{ name: string }>(
      `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'sync' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it('keeps accounts apart, even with the same row ids and device', async () => {
    const them = await createUser(database);
    await push(me.id, 'phone', 0, [row('one', 1_000, { owner: 'me' })]);
    await push(them.id, 'phone', 0, [row('one', 2_000, { owner: 'them' })]);
    expect((await pull(me.id, 'web', 0)).rows).toEqual([row('one', 1_000, { owner: 'me' })]);
    expect((await pull(them.id, 'web', 0)).rows).toEqual([row('one', 2_000, { owner: 'them' })]);
    expect(await summary(me.id)).toEqual({ sessions: 0, solves: 1 });
    await push(them.id, 'phone', 1, [gone('one', 3_000)]);
    expect((await pull(me.id, 'web', 0)).rows).toEqual([row('one', 1_000, { owner: 'me' })]);
  });

  it('refuses a deleted account whose token still works', async () => {
    await database.query('delete from auth.users where id = $1', [me.id]);
    const refused = { status: 401, code: 'signedOut' };
    expect(await failure(push(me.id, 'phone', 0, []))).toEqual(refused);
    expect(await failure(pull(me.id, 'phone', 0))).toEqual(refused);
    expect(await failure(summary(me.id))).toEqual(refused);
  });
});

describe('sync', () => {
  it('brings to one device what the other sent, and not its own', async () => {
    const answer = await push(me.id, 'phone', 0, [row('one', 1_000)]);
    expect(answer).toMatchObject({ previousRevision: 0, revision: 1 });
    const page = await pull(me.id, 'web', 0);
    expect(page).toMatchObject({ rows: [row('one', 1_000)], revision: 1, next: null });
    expect(Math.abs(page.now - Date.now())).toBeLessThan(5_000);
    expect((await pull(me.id, 'phone', 0)).rows).toEqual([]);
    expect((await pull(me.id, 'web', 1)).rows).toEqual([]);
  });

  it('starts empty', async () => {
    expect(await pull(me.id, 'web', 0)).toMatchObject({ rows: [], revision: 0, next: null });
    expect(await summary(me.id)).toEqual({ sessions: 0, solves: 0 });
  });

  it('keeps the newest of two edits made without seeing each other', async () => {
    await push(me.id, 'phone', 0, [row('one', 2_000, { from: 'phone' })]);
    await push(me.id, 'web', 0, [row('one', 1_000, { from: 'web' })]);
    expect((await pull(me.id, 'tablet', 0)).rows[0]!.data).toMatchObject({ from: 'phone' });
    await push(me.id, 'web', 0, [row('one', 2_000, { from: 'web' })]);
    expect((await pull(me.id, 'tablet', 0)).rows[0]!.data).toMatchObject({ from: 'phone' });
    await push(me.id, 'web', 0, [row('one', 3_000, { from: 'web' })]);
    expect((await pull(me.id, 'tablet', 0)).rows[0]!.data).toMatchObject({ from: 'web' });
  });

  it('takes an edit made after seeing the row, even with an earlier stamp', async () => {
    await push(me.id, 'phone', 0, [row('one', 2_000, { from: 'phone' })]);
    await push(me.id, 'web', 1, [row('one', 1_000, { from: 'web' })]);
    expect((await pull(me.id, 'tablet', 0)).rows[0]!.data).toMatchObject({ from: 'web' });
  });

  it("takes a device's own later edit, even if it hasn't read since", async () => {
    await push(me.id, 'phone', 0, [row('one', 2_000, { edit: 1 })]);
    await push(me.id, 'phone', 0, [row('one', 1_000, { edit: 2 })]);
    expect((await pull(me.id, 'web', 0)).rows[0]!.data).toMatchObject({ edit: 2 });
  });

  it('counts a stamp in the future as now', async () => {
    await push(me.id, 'phone', 0, [row('one', Date.now() + 1e10)]);
    const page = await pull(me.id, 'web', 0);
    expect(page.rows[0]!.stamp).toBeLessThanOrEqual(page.now);
  });

  it('remembers deletions, without the data, and forgets them when undone', async () => {
    await push(me.id, 'phone', 0, [row('one', 1_000)]);
    await push(me.id, 'phone', 1, [gone('one', 2_000)]);
    expect((await pull(me.id, 'web', 0)).rows).toEqual([gone('one', 2_000)]);
    const { rows } = await database.query<{ data: unknown }>(
      'select data from sync.rows where account_id = $1',
      [me.id],
    );
    expect(rows).toEqual([{ data: null }]);
    expect(await summary(me.id)).toEqual({ sessions: 0, solves: 0 });
    await push(me.id, 'phone', 2, [row('one', 3_000)]);
    expect(await summary(me.id)).toEqual({ sessions: 0, solves: 1 });
  });

  it('keeps every kind of value exactly', async () => {
    const values = {
      text: `"aspas" ção 🧊 '; drop table sync.rows; --`,
      none: null,
      yes: true,
      float: 1.5,
      big: 1_764_460_000_123,
    };
    await push(me.id, 'phone', 0, [row('one', 1_000, values)]);
    expect((await pull(me.id, 'web', 0)).rows[0]!.data).toMatchObject(values);
  });

  it('counts what the account has', async () => {
    const session: SyncRow = { ...row('main', 1_000), kind: 'session' };
    await push(me.id, 'phone', 0, [session, row('one', 1_000), row('two', 1_000), gone('x', 1)]);
    expect(await summary(me.id)).toEqual({ sessions: 1, solves: 2 });
  });

  it('pages through many rows without missing or repeating any', async () => {
    for (let batch = 0; batch < 3; batch++) {
      const rows = Array.from({ length: 400 }, (_, index) => row(`${batch}-${index}`, 1_000));
      await push(me.id, 'phone', batch, rows);
    }
    const found: string[] = [];
    let after: string | null = null;
    let pages = 0;
    do {
      const page: PulledPage = await pull(me.id, 'web', 0, after);
      found.push(...page.rows.map((pulled) => pulled.id));
      after = page.next;
      pages++;
    } while (after !== null);
    expect(pages).toBe(3);
    expect(new Set(found).size).toBe(1_200);
    expect(found.length).toBe(1_200);
  });

  it('splits large rows over pages', async () => {
    const moves = 'x'.repeat(60_000);
    for (let batch = 0; batch < 2; batch++) {
      const rows = Array.from({ length: 20 }, (_, index) => row(`${batch}-${index}`, 1, { moves }));
      await push(me.id, 'phone', batch, rows);
    }
    const first = await pull(me.id, 'web', 0);
    expect(first.rows.length).toBe(24);
    const second = await pull(me.id, 'web', 0, first.next);
    expect(first.rows.length + second.rows.length).toBe(40);
    expect(second.next).toBeNull();
  });
});

describe('limits', () => {
  const invalid: [string, unknown][] = [
    ['not a list', { rows: [] }],
    ['nothing', null],
    ['a null row', [null]],
    ['a text row', ['row']],
    ['another kind', [{ ...row('one', 1), kind: 'user' }]],
    ['no kind', [{ ...row('one', 1), kind: undefined }]],
    ['an empty id', [row('', 1)]],
    ['a long id', [row('x'.repeat(129), 1)]],
    ['a numeric id', [{ ...row('one', 1), id: 1, data: { id: 1 } }]],
    ['a negative stamp', [row('one', -1)]],
    ['a fractional stamp', [row('one', 1.5)]],
    ['a text stamp', [{ ...row('one', 1), stamp: '1000' }]],
    ['a huge stamp', [{ ...row('one', 1), stamp: 1e20 }]],
    ['no stamp', [{ ...row('one', 1), stamp: undefined }]],
    ['deleted as text', [{ ...row('one', 1), deleted: 'false' }]],
    ['no data', [{ ...row('one', 1), data: null }]],
    ['data missing', [{ ...row('one', 1), data: undefined }]],
    ['data of another row', [{ ...row('one', 1), data: { id: 'two' } }]],
    ['data that is a list', [{ ...row('one', 1), data: [] }]],
    ['deleted with data', [{ ...row('one', 1), deleted: true }]],
    ['the same row twice', [row('one', 1), row('one', 2)]],
    ['too many rows', Array.from({ length: 501 }, (_, index) => row(`row-${index}`, 1))],
    ['a huge row', [row('one', 1, { moves: 'x'.repeat(64_000) })]],
    [
      'too much at once',
      Array.from({ length: 40 }, (_, index) => row(`${index}`, 1, { moves: 'x'.repeat(50_000) })),
    ],
  ];
  it.each(invalid)('refuses %s, and saves nothing', async (_, rows) => {
    const good = Array.isArray(rows) ? [...(rows as unknown[]), row('good', 1)] : rows;
    const refused = await failure(push(me.id, 'phone', 0, good));
    expect([400, 413]).toContain(refused?.status);
    expect(await pull(me.id, 'web', 0)).toMatchObject({ rows: [], revision: 0 });
  });

  it('accepts exactly the most allowed', async () => {
    const rows = Array.from({ length: 500 }, (_, index) => row(`row-${index}`, 1));
    expect(await failure(push(me.id, 'phone', 0, rows))).toBeNull();
  });

  it.each([
    ['', 0],
    ['x'.repeat(129), 0],
    ['phone', -1],
  ])('refuses a caller like %s at %i', async (device, since) => {
    const refused = { status: 400, code: 'invalidCaller' };
    expect(await failure(push(me.id, device, since, []))).toEqual(refused);
    expect(await failure(pull(me.id, device, since))).toEqual(refused);
  });

  it.each(['x', '[]', '[1]', '{"a":1}', '["x","solve","y"]', '[1,null,"y"]', "'; drop"])(
    'refuses a made-up page %s',
    async (after) => {
      const refused = await failure(pull(me.id, 'web', 0, after));
      expect(refused).toEqual({ status: 400, code: 'invalidCursor' });
    },
  );

  it('stops an account that stored too much, and counts each row once', async () => {
    await push(me.id, 'phone', 0, [row('one', 1_000), row('two', 1_000)]);
    await push(me.id, 'phone', 1, [row('one', 2_000)]);
    const total = async () =>
      (
        await database.query<{ total: number }>(
          'select total from sync.accounts where account_id = $1',
          [me.id],
        )
      ).rows[0]!.total;
    expect(await total()).toBe(2);
    await database.query('update sync.accounts set total = 199999 where account_id = $1', [me.id]);
    await push(me.id, 'phone', 2, [row('three', 1_000)]);
    const refused = await failure(push(me.id, 'phone', 3, [row('four', 1_000)]));
    expect(refused).toEqual({ status: 413, code: 'accountFull' });
    expect((await pull(me.id, 'web', 0)).rows.map(({ id }) => id)).not.toContain('four');
    // Editing and deleting still work when full.
    expect(await failure(push(me.id, 'phone', 3, [gone('one', 3_000)]))).toBeNull();
  });
});

describe('deleting', () => {
  it('needs the email, and removes everything of this account only', async () => {
    const them = await createUser(database);
    await push(me.id, 'phone', 0, [row('one', 1_000)]);
    await push(them.id, 'phone', 0, [row('two', 1_000)]);
    const remove = (email: string) =>
      asCaller(database, me.id, 'select public.delete_account($1)', [email]);
    const refused = { status: 400, code: 'notConfirmed' };
    expect(await failure(remove(them.email))).toEqual(refused);
    expect(await failure(remove(''))).toEqual(refused);
    expect(await failure(remove(me.email.toUpperCase()))).toBeNull();
    for (const table of ['sync.rows', 'sync.accounts']) {
      const { rows } = await database.query(`select 1 from ${table} where account_id = $1`, [
        me.id,
      ]);
      expect(rows).toEqual([]);
    }
    expect((await pull(them.id, 'web', 0)).rows).toEqual([row('two', 1_000)]);
  });

  it('removes accounts never confirmed for a week, and no others', async () => {
    const add = async (age: string, confirmed: boolean, signedIn: boolean) => {
      const { id } = await createUser(database);
      await database.query(
        `update auth.users set created_at = now() - $2::interval,
           email_confirmed_at = case when $3 then now() end,
           last_sign_in_at = case when $4 then now() end
         where id = $1`,
        [id, age, confirmed, signedIn],
      );
      return id;
    };
    const old = await add('8 days', false, false);
    const kept = [
      await add('6 days', false, false),
      await add('8 days', true, true),
      await add('8 days', true, false),
      await add('8 days', false, true),
    ];
    await database.query('select sync.remove_unconfirmed_accounts()');
    const { rows } = await database.query<{ id: string }>(
      'select id from auth.users where id = any($1)',
      [[old, ...kept]],
    );
    expect(rows.map(({ id }) => id).sort()).toEqual([...kept].sort());
  });
});
