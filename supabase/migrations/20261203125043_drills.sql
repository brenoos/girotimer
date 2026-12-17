-- Drills: timed tries of one thing being trained (src/core/drills), kept in
-- the account like sessions and solves, with the same rules of who wins and
-- the same limits: they are rows of sync.rows of another kind.
--
-- Versions of the app from before drills are installed and don't know them, so
-- they must never get one, and nothing may change for them. They call these
-- functions by the names of their parameters; a parameter they don't send,
-- `kinds`, is what asks for drills:
--
-- * sync_pull without `kinds` answers exactly as before: only sessions and
--   solves. The other rows are left out before the page is cut, so a page is
--   full whenever there are rows to fill it, `next` is the place of a row they
--   got, and `revision` is the account's, as always. Drills sent by other
--   devices only make that number grow: the next pull brings nothing and moves
--   them past it.
-- * sync_pull with `kinds` brings the kinds asked for, and answers which of
--   them it knows. An app that was updated has read sessions and solves up to
--   some revision, but no drills: it keeps a second revision for them and asks
--   for the ones it missed with `kinds` = {drill}.
-- * sync_summary without `kinds` counts as before; with drill among the kinds
--   it counts them too.
-- * sync_push takes drills, and nothing else about it changes. An older app has
--   none to send. An app only sends them to a server that answered for them.
-- * A server without this migration has no function with `kinds`: the API
--   answers 404, and the app calls it the way it knows. Its drills wait.
--
-- "Use only this device's" on an app from before drills deletes what it read
-- from the account, which has no drills in it: they stay. Nobody was asked
-- about them, and an app that can't show them can't ask. Deleting the account
-- deletes everything in it, as before.
--
-- A new parameter makes a new function, and two with the same name would make
-- the calls without it ambiguous: the old ones are dropped. Run it all in one
-- transaction, so that no app finds them missing in between.

alter table sync.rows drop constraint rows_kind_check;
alter table sync.rows add constraint rows_kind_check check (kind in ('session', 'solve', 'drill'));

drop function public.sync_pull(text, bigint, text);
drop function public.sync_summary();

-- The kinds of a request: the first two unless it asks. Those not known here
-- (from a newer app) are left out.
create function sync.asked(kinds text[]) returns text[]
language plpgsql immutable set search_path = '' as $$
begin
  if kinds is null then
    return array['session', 'solve'];
  end if;
  if cardinality(kinds) > 16 then
    raise exception 'invalidKinds' using errcode = 'PT400';
  end if;
  return array(
    select known.kind from unnest(array['session', 'solve', 'drill']) as known (kind)
    where known.kind = any (kinds)
  );
end
$$;

-- What other devices changed after the revision the caller has read, a page
-- at a time. Stable, so the whole call sees one moment of the database.
create function public.sync_pull(
  device_id text, since bigint, after text default null, kinds text[] default null
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  account uuid := sync.caller();
  wanted text[] := sync.asked(kinds);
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
      and stored.kind = any (wanted)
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
  -- Only for who asked: the answer to the others is the one it always was.
  if kinds is not null then
    page := page || jsonb_build_object('kinds', to_jsonb(wanted));
  end if;
  return page;
end
$$;

-- Saves rows. One that another device changed after the revision the caller
-- had read is only replaced by a newer stamp; the rest always are, since the
-- caller had already seen what it replaces. A stamp in the future counts as
-- now, so a wrong clock can't win forever.
--
-- The same as before but for the kinds. It doesn't change its parameters, so
-- it is replaced in place and keeps who can call it.
create or replace function public.sync_push(device_id text, since bigint, changes jsonb)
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
        value ->> 'kind' in ('session', 'solve', 'drill')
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
create function public.sync_summary(kinds text[] default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  account uuid := sync.caller();
  wanted text[] := sync.asked(kinds);
begin
  return (
    select jsonb_build_object(
      'sessions', count(*) filter (where stored.kind = 'session'),
      'solves', count(*) filter (where stored.kind = 'solve')
    ) || case when 'drill' = any (wanted) then
      jsonb_build_object('drills', count(*) filter (where stored.kind = 'drill'))
    else '{}'::jsonb end
    from sync.rows as stored
    where stored.account_id = account and not stored.deleted
  );
end
$$;

-- Functions are open to everyone when created. Close the new ones, open the
-- two that the app calls, to who could call them before.
revoke execute on function sync.asked(text[]) from public, anon, authenticated;
revoke execute on function
  public.sync_pull(text, bigint, text, text[]),
  public.sync_summary(text[])
from public, anon;
grant execute on function
  public.sync_pull(text, bigint, text, text[]),
  public.sync_summary(text[])
to authenticated;
