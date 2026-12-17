-- How much one account can store, and how often it can save.
--
-- Until now an account was limited to 200 000 rows of up to 64 KB each, about
-- 12.8 GB, and any email makes an account: one person alone could fill the
-- project's database and stop the sync of everybody. Now:
--
-- * `bytes` is what the account's data takes, as text (octet_length of
--   data::text, the same for every row and on every server; a deleted row
--   takes nothing). Each push adds what it grew, and takes away what the rows
--   it replaced or deleted had. A push that makes the account grow past
--   100 MB is refused with accountFull, as when it passes 200 000 rows; one
--   that doesn't grow it always goes through, so editing and deleting still
--   work in a full account, and deleting frees room. 100 MB is about 290 000
--   solves without moves (340 B each; the 200 000 rows come first), 55 000
--   with moves (1.8 KB) or 40 000 with moves and their analysis (2.5 KB).
-- * `busy_until` spaces the pushes of the account: each takes five seconds of
--   it, from now or from where the last one left it, and a push that would
--   take it more than 300 of them (25 minutes) ahead is refused with tooMany
--   (PT429, the API answers 429). So up to 300 pushes in a row, enough to send
--   a whole account (400 rows each), and then 12 a minute, more than one
--   person solving makes. A refused push changes nothing, this included: the
--   app tries again at its next sync.
--
-- Versions of the app from before drills call sync_push the same way, and get
-- the same answers: both errors are ones they already know (413 and 429).
-- sync_pull and sync_summary don't change.
--
-- It doesn't change sync_push's parameters, so the function is replaced in
-- place and keeps who can call it. Run it all in one transaction: the table is
-- locked from the first statement, so no push finds it half done.

alter table sync.accounts
  add column bytes bigint not null default 0,
  add column busy_until bigint not null default 0;

update sync.accounts set bytes = coalesce((
  select sum(octet_length(stored.data::text)) from sync.rows as stored
  where stored.account_id = accounts.account_id
), 0);

-- Saves rows. One that another device changed after the revision the caller
-- had read is only replaced by a newer stamp; the rest always are, since the
-- caller had already seen what it replaces. A stamp in the future counts as
-- now, so a wrong clock can't win forever.
create or replace function public.sync_push(device_id text, since bigint, changes jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  account uuid := sync.caller();
  now_ms bigint := sync.clock();
  new_revision bigint;
  busy bigint;
  added integer;
  grown bigint;
  kept integer;
  used bigint;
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
  insert into sync.accounts as existing (account_id, revision, busy_until)
  values (account, 1, now_ms + 5000)
  on conflict (account_id) do update set
    revision = existing.revision + 1,
    busy_until = greatest(existing.busy_until, now_ms) + 5000
  returning existing.revision, existing.busy_until into new_revision, busy;
  if busy - now_ms > 300 * 5000 then
    raise exception 'tooMany' using errcode = 'PT429';
  end if;

  -- Every part of the statement sees the rows as they were before it.
  with previous as (
    select stored.kind, stored.id, octet_length(stored.data::text) as size
    from sync.rows as stored
    join jsonb_array_elements(changes) as change (value)
      on stored.kind = value ->> 'kind' and stored.id = value ->> 'id'
    where stored.account_id = account
  ),
  saved as (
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
    returning stored.kind, stored.id, (stored.xmax = 0) as is_new,
      octet_length(stored.data::text) as size
  )
  select count(*) filter (where saved.is_new),
    coalesce(sum(coalesce(saved.size, 0) - coalesce(previous.size, 0)), 0)
  into added, grown
  from saved left join previous on previous.kind = saved.kind and previous.id = saved.id;

  update sync.accounts set total = accounts.total + added, bytes = accounts.bytes + grown
  where accounts.account_id = account
  returning accounts.total, accounts.bytes into kept, used;
  if (added > 0 and kept > 200000) or (grown > 0 and used > 100000000) then
    raise exception 'accountFull' using errcode = 'PT413';
  end if;

  return jsonb_build_object(
    'previousRevision', new_revision - 1, 'revision', new_revision, 'now', now_ms
  );
end
$$;
