-- Account sync: the sessions and solves of each account, as opaque rows.
--
-- The app never touches the tables: they live in a schema the API doesn't
-- expose, with row level security on and no policy, and nobody but the owner
-- has rights on them. It calls the functions at the end, which work only on
-- the account of whoever is signed in (auth.uid()), never on one given to them.
--
-- The rules of who wins (see sync_push) have their other half in the app, in
-- src/core/sync. Both are tested together in supabase/tests.

create schema sync;
revoke all on schema sync from public, anon, authenticated;

-- Each push takes the account's next revision.
create table sync.accounts (
  account_id uuid primary key references auth.users (id) on delete cascade,
  revision bigint not null default 0,
  -- Rows kept, deleted ones included, to limit how much one account can store.
  total integer not null default 0
);

-- A deleted row stays, without data, so other devices learn it was deleted.
create table sync.rows (
  account_id uuid not null references auth.users (id) on delete cascade,
  kind text collate "C" not null check (kind in ('session', 'solve')),
  id text collate "C" not null,
  -- When it changed, in ms, in this server's clock.
  stamp bigint not null,
  deleted boolean not null,
  data jsonb,
  device_id text not null,
  revision bigint not null,
  primary key (account_id, kind, id),
  check (deleted = (data is null))
);

create index rows_revision_idx on sync.rows (account_id, revision, kind, id);

alter table sync.accounts enable row level security;
alter table sync.rows enable row level security;
revoke all on sync.accounts, sync.rows from public, anon, authenticated;

-- Errors reach the app as an HTTP status (PT400 → 400) and a short code.

-- The account of whoever is calling. Refuses one that was deleted but whose
-- access token hasn't expired yet.
create function sync.caller() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
begin
  if account is null or not exists (select 1 from auth.users where users.id = account) then
    raise exception 'signedOut' using errcode = 'PT401';
  end if;
  return account;
end
$$;

create function sync.clock() returns bigint
language sql volatile set search_path = '' as $$
  select floor(extract(epoch from clock_timestamp()) * 1000)::bigint
$$;

create function sync.check_caller(device_id text, since bigint) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if device_id is null or length(device_id) not between 1 and 128
    or since is null or since < 0 then
    raise exception 'invalidCaller' using errcode = 'PT400';
  end if;
end
$$;

-- What other devices changed after the revision the caller has read, a page
-- at a time. Stable, so the whole call sees one moment of the database.
create function public.sync_pull(device_id text, since bigint, after text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  account uuid := sync.caller();
  from_revision bigint := since;
  from_kind text := null;
  from_id text := null;
  position jsonb;
  page jsonb;
begin
  perform sync.check_caller(device_id, since);
  if after is not null then
    begin
      position := after::jsonb;
      from_revision := (position ->> 0)::bigint;
      from_kind := position ->> 1;
      from_id := position ->> 2;
    exception when others then
      from_revision := null;
    end;
    if from_revision is null or from_kind is null or from_id is null then
      raise exception 'invalidCursor' using errcode = 'PT400';
    end if;
  end if;

  with found as (
    select stored.kind, stored.id, stored.stamp, stored.deleted, stored.data, stored.revision
    from sync.rows as stored
    where stored.account_id = account
      and stored.device_id <> sync_pull.device_id
      and (
        stored.revision > from_revision
        or (
          from_kind is not null
          and stored.revision = from_revision
          and (stored.kind, stored.id) > (from_kind collate "C", from_id collate "C")
        )
      )
    order by stored.revision, stored.kind, stored.id
    limit 501
  ),
  numbered as (
    select found.*,
      row_number() over ordered as place,
      sum(coalesce(length(found.data::text), 0)) over ordered as characters
    from found
    window ordered as (order by found.revision, found.kind, found.id)
  ),
  kept as (
    select * from numbered where place = 1 or (place <= 500 and characters <= 1500000)
  )
  select jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'kind', kept.kind, 'id', kept.id, 'stamp', kept.stamp,
          'deleted', kept.deleted, 'data', kept.data
        ) order by kept.place
      ) from kept
    ), '[]'::jsonb),
    'next', case when (select count(*) from kept) < (select count(*) from found) then (
      select jsonb_build_array(kept.revision, kept.kind, kept.id)::text
      from kept order by kept.place desc limit 1
    ) end,
    'revision', coalesce((
      select accounts.revision from sync.accounts where accounts.account_id = account
    ), 0),
    'now', sync.clock()
  ) into page;
  return page;
end
$$;

-- Saves rows. One that another device changed after the revision the caller
-- had read is only replaced by a newer stamp; the rest always are, since the
-- caller had already seen what it replaces. A stamp in the future counts as
-- now, so a wrong clock can't win forever.
create function public.sync_push(device_id text, since bigint, changes jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  account uuid := sync.caller();
  now_ms bigint := sync.clock();
  new_revision bigint;
  added integer;
  kept integer;
begin
  perform sync.check_caller(device_id, since);
  if changes is null or jsonb_typeof(changes) <> 'array' or jsonb_array_length(changes) > 500 then
    raise exception 'invalidRows' using errcode = 'PT400';
  end if;
  if length(changes::text) > 1500000 then
    raise exception 'tooLarge' using errcode = 'PT413';
  end if;
  if exists (
    select 1 from jsonb_array_elements(changes) as change (value)
    where not coalesce(
      case when jsonb_typeof(value) = 'object' then
        value ->> 'kind' in ('session', 'solve')
        and jsonb_typeof(value -> 'id') = 'string'
        and length(value ->> 'id') between 1 and 128
        and jsonb_typeof(value -> 'stamp') = 'number'
        and value ->> 'stamp' ~ '^[0-9]{1,15}$'
        and jsonb_typeof(value -> 'deleted') = 'boolean'
        and case when value -> 'deleted' = 'true'::jsonb
          then value -> 'data' = 'null'::jsonb
          else jsonb_typeof(value -> 'data') = 'object'
            and value -> 'data' -> 'id' = value -> 'id'
            and length((value -> 'data')::text) <= 64000
        end
      end,
      false
    )
  ) then
    raise exception 'invalidRow' using errcode = 'PT400';
  end if;
  if exists (
    select 1 from jsonb_array_elements(changes) as change (value)
    group by value ->> 'kind', value ->> 'id' having count(*) > 1
  ) then
    raise exception 'repeatedRow' using errcode = 'PT400';
  end if;

  -- Locks the account until the end: two devices can't save at the same time.
  insert into sync.accounts as existing (account_id, revision) values (account, 1)
  on conflict (account_id) do update set revision = existing.revision + 1
  returning existing.revision into new_revision;

  with saved as (
    insert into sync.rows as stored
      (account_id, kind, id, stamp, deleted, data, device_id, revision)
    select account, value ->> 'kind', value ->> 'id',
      least((value ->> 'stamp')::bigint, now_ms),
      (value ->> 'deleted')::boolean,
      case when (value ->> 'deleted')::boolean then null else value -> 'data' end,
      sync_push.device_id, new_revision
    from jsonb_array_elements(changes) as change (value)
    on conflict (account_id, kind, id) do update set
      stamp = excluded.stamp, deleted = excluded.deleted, data = excluded.data,
      device_id = excluded.device_id, revision = excluded.revision
    where stored.revision <= sync_push.since
      or stored.device_id = excluded.device_id
      or excluded.stamp > stored.stamp
    returning (stored.xmax = 0) as is_new
  )
  select count(*) filter (where saved.is_new) into added from saved;

  update sync.accounts set total = accounts.total + added
  where accounts.account_id = account
  returning accounts.total into kept;
  if kept > 200000 then
    raise exception 'accountFull' using errcode = 'PT413';
  end if;

  return jsonb_build_object(
    'previousRevision', new_revision - 1, 'revision', new_revision, 'now', now_ms
  );
end
$$;

-- How much the account has, to ask what to do when the device has data too.
create function public.sync_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  account uuid := sync.caller();
begin
  return (
    select jsonb_build_object(
      'sessions', count(*) filter (where stored.kind = 'session'),
      'solves', count(*) filter (where stored.kind = 'solve')
    )
    from sync.rows as stored
    where stored.account_id = account and not stored.deleted
  );
end
$$;

-- Deletes the caller's account and, by the cascades, everything in it. The
-- email has to be given, so a single mistaken call can't do it.
create function public.delete_account(email text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  account uuid := sync.caller();
begin
  delete from auth.users
  where users.id = account and lower(users.email) = lower(delete_account.email);
  if not found then
    raise exception 'notConfirmed' using errcode = 'PT400';
  end if;
end
$$;

-- Functions are open to everyone when created. Close all, open the four.
revoke execute on all functions in schema sync from public, anon, authenticated;
revoke execute on function
  public.sync_pull(text, bigint, text),
  public.sync_push(text, bigint, jsonb),
  public.sync_summary(),
  public.delete_account(text)
from public, anon;
grant execute on function
  public.sync_pull(text, bigint, text),
  public.sync_push(text, bigint, jsonb),
  public.sync_summary(),
  public.delete_account(text)
to authenticated;
