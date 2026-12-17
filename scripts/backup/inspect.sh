#!/usr/bin/env bash
# Says what a restored database holds, as one line of JSON, for check.mjs:
# the migrations it records, its tables, the functions the app calls, what
# points to auth.users, which tables of auth have rows, and how many rows the
# counted tables have. Something
# missing shows as missing (a null count, an absent name), never as an error.
#
#   TARGET_DATABASE_URL=… scripts/backup/inspect.sh > facts.json
set -euo pipefail

: "${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL to the address of the restored database}"

psql --dbname="$TARGET_DATABASE_URL" --no-psqlrc --quiet --tuples-only --no-align \
  --set=ON_ERROR_STOP=1 <<'SQL'
with counted (name) as (
  values ('auth.users'), ('auth.identities'), ('sync.accounts'), ('sync.rows')
),
relations as (
  select namespaces.nspname || '.' || classes.relname as name, classes.oid
  from pg_class as classes
  join pg_namespace as namespaces on namespaces.oid = classes.relnamespace
  where classes.relkind = 'r'
    and namespaces.nspname in ('auth', 'public', 'sync', 'supabase_migrations')
)
select json_build_object(
  'migrations', case
    when to_regclass('supabase_migrations.schema_migrations') is null then null
    else (
      select array_to_json(xpath(
        '/table/row/version/text()',
        query_to_xml(
          'select version from supabase_migrations.schema_migrations order by version',
          false, false, ''
        )
      )::text[])
    )
  end,
  'tables', (select coalesce(json_agg(name order by name), '[]') from relations),
  'authTablesWithRows', (
    select coalesce(json_agg(name order by name), '[]')
    from relations
    where name like 'auth.%' and (xpath(
      '/row/found/text()',
      query_to_xml(format('select exists (select from %s) as found', oid::regclass), false, true, '')
    ))[1]::text = 'true'
  ),
  'functions', (
    select coalesce(json_agg(distinct procedures.proname), '[]')
    from pg_proc as procedures
    where procedures.pronamespace = to_regnamespace('public')
  ),
  'foreignKeys', (
    select coalesce(json_agg(origin.name || ' -> ' || destination.name order by origin.name), '[]')
    from pg_constraint as constraints
    join relations as origin on origin.oid = constraints.conrelid
    join relations as destination on destination.oid = constraints.confrelid
    where constraints.contype = 'f'
  ),
  'counts', (
    select json_object_agg(
      counted.name,
      case
        when to_regclass(counted.name) is null then null
        else (xpath(
          '/row/count/text()',
          query_to_xml(format('select count(*) from %s', counted.name), false, true, '')
        ))[1]::text::bigint
      end
    )
    from counted
  )
);
SQL
