/// <reference types="node" />
import { readFileSync } from 'node:fs';

import { PGlite } from '@electric-sql/pglite';

const migration = (name: string) =>
  readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8');

/**
 * The parts of Supabase the migrations rely on: its roles, `auth.users`, and
 * `auth.uid()` reading who the API says is calling. Like the real one, it
 * opens every new function and table in `public` to the API's roles.
 */
const SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  create schema auth;
  grant usage on schema auth to anon, authenticated;
  create table auth.users (
    id uuid primary key,
    email text unique,
    created_at timestamptz not null default now(),
    email_confirmed_at timestamptz,
    last_sign_in_at timestamptz
  );
  alter table auth.users enable row level security;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  $$;
`.replace(
  "select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'",
  "select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid",
);

/**
 * The account's server after every migration, or as it was before drills
 * (`withDrills: false`), to be upgraded with `addDrills`, or before the quota
 * (`withQuota: false`), to be upgraded with `addQuota`.
 */
export async function createDatabase({
  withDrills = true,
  withQuota = withDrills,
}: { withDrills?: boolean; withQuota?: boolean } = {}) {
  const database = new PGlite();
  await database.exec(SUPABASE);
  await database.exec(migration('20261130114132_sync'));
  // pg_cron isn't in PGlite: only what it runs is tested.
  await database.exec(migration('20261130114142_cleanup').split('create extension')[0]!);
  if (withDrills) await addDrills(database);
  if (withQuota) await addQuota(database);
  return database;
}

export async function addDrills(database: PGlite) {
  await database.exec(migration('20261203125043_drills'));
}

export async function addQuota(database: PGlite) {
  await database.exec(migration('20261203213019_quota'));
}

export type Failure = { status: number; code: string };

/** Runs one statement the way Supabase's API does: as a role, with the caller's claims. */
export async function asCaller<Row>(
  database: PGlite,
  account: string | null,
  sql: string,
  parameters: unknown[] = [],
): Promise<Row[]> {
  return database.transaction(async (transaction) => {
    const claims = account ? JSON.stringify({ sub: account, role: 'authenticated' }) : '';
    await transaction.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    await transaction.exec(`set local role ${account ? 'authenticated' : 'anon'}`);
    const { rows } = await transaction.query<Row>(sql, parameters);
    return rows;
  });
}

/** The HTTP status and code the API would answer for an error raised by the functions. */
export function failureOf(error: unknown): Failure {
  const { code = '', message = '' } = error as { code?: string; message?: string };
  if (code.startsWith('PT')) return { status: Number(code.slice(2)), code: message };
  if (code === '42501') return { status: 403, code: 'denied' };
  // No function with these parameters.
  if (code === '42883') return { status: 404, code: 'PGRST202' };
  return { status: 500, code: message };
}

export async function createUser(database: PGlite, email = `${crypto.randomUUID()}@giro.test`) {
  const id = crypto.randomUUID();
  await database.query(
    'insert into auth.users (id, email, email_confirmed_at, last_sign_in_at) values ($1, $2, now(), now())',
    [id, email],
  );
  return { id, email };
}
