#!/usr/bin/env bash
# Copies a Supabase project's database into a folder: what a backup holds.
#
#   SOURCE_DATABASE_URL=… scripts/backup/dump.sh <folder>
#
# The address comes only from the environment, never from an argument, and is
# never printed. From GitHub it has to be the session pooler's (port 5432 of
# …pooler.supabase.com): the direct address is IPv6 only (docs/SUPABASE.md).
#
# What it writes:
#   database.dump   pg_dump, custom format: the schemas auth, public, sync and
#                   supabase_migrations, structure and data. Of auth, only
#                   the rows of its users: nobody's session is in a copy
#   cron-jobs.sql   the pg_cron jobs, as the calls that schedule them again
#   roles.txt       the roles the dump names as owners and in grants
#   manifest.json   when it was taken, and how many rows the source had
#
# The row counts and the dump read the same snapshot of the database, so a
# restore can be compared with them exactly, whatever was written meanwhile.
set -euo pipefail

: "${SOURCE_DATABASE_URL:?Set SOURCE_DATABASE_URL to the address of the database to copy}"
folder="${1:?Usage: dump.sh <folder>}"
mkdir -p "$folder"

schemas=(auth public sync supabase_migrations)

query=(
  psql --dbname="$SOURCE_DATABASE_URL" --no-psqlrc --quiet --tuples-only --no-align
  --set=ON_ERROR_STOP=1
)

# A first connection with its errors hidden: for an address it can't read,
# libpq's message quotes pieces of it, and a password with "@" or "/" in it
# ends up in the log as if it were the host.
if ! "${query[@]}" --command='select 1' >/dev/null 2>&1; then
  echo 'Could not connect to the source database. The details are hidden, since' \
    'they can quote the address. Check the secret: the session pooler address,' \
    'with a password of letters and digits only (or percent-encoded).' >&2
  exit 1
fi

# pg_dump refuses a server newer than itself, with a message that doesn't say
# what to do about it.
server_major="$("${query[@]}" --command="select current_setting('server_version_num')::integer / 10000")"
client_major="$(pg_dump --version | sed -E 's/[^0-9]*([0-9]+).*/\1/')"
if ((client_major < server_major)); then
  echo "pg_dump is version $client_major and the database is $server_major:" \
    "use the tools of Postgres $server_major or newer (POSTGRES_IMAGE in the workflow)." >&2
  exit 1
fi

# One session stays open in a transaction and lends its snapshot to pg_dump.
coproc SNAPSHOT { "${query[@]}"; }
snapshot_input="${SNAPSHOT[1]}"
snapshot_output="${SNAPSHOT[0]}"
snapshot_process="$SNAPSHOT_PID"

# Empty if the session is gone or never answers.
answer=''
ask() {
  answer=''
  printf '%s\n' "$1" >&"$snapshot_input"
  IFS= read -r -t 120 answer <&"$snapshot_output" || true
}

printf '%s\n' 'begin transaction isolation level repeatable read, read only;' >&"$snapshot_input"
ask 'select pg_export_snapshot();'
snapshot="$answer"
if [[ -z "$snapshot" ]]; then
  echo 'Could not open a snapshot of the database.' >&2
  exit 1
fi

ask "select json_build_object(
  'takenAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'),
  'serverVersion', current_setting('server_version'),
  'counts', json_build_object(
    'auth.users', (select count(*) from auth.users),
    'auth.identities', (select count(*) from auth.identities),
    'sync.accounts', (select count(*) from sync.accounts),
    'sync.rows', (select count(*) from sync.rows)
  )
);"
manifest="$answer"
if [[ -z "$manifest" ]]; then
  echo 'Could not count the rows of the source.' >&2
  exit 1
fi
printf '%s\n' "$manifest" >"$folder/manifest.json"

# Whoever held a copy with the sessions in it could use the accounts signed in
# when it was made, and a restore has no use for them. The tables to keep are
# named, not the ones to leave out: one Supabase adds later stays out too.
ask "select string_agg(format('%I.%I', namespaces.nspname, classes.relname), ' ' order by classes.relname)
  from pg_class as classes
  join pg_namespace as namespaces on namespaces.oid = classes.relnamespace
  where namespaces.nspname = 'auth' and classes.relkind in ('r', 'p')
    and classes.relname not in ('users', 'identities', 'schema_migrations');"
if [[ -z "$answer" ]]; then
  echo 'Could not list the tables of auth to leave empty.' >&2
  exit 1
fi
read -r -a emptied <<<"$answer"
table_options=()
for table in "${emptied[@]}"; do
  table_options+=("--exclude-table-data=$table")
done

schema_options=()
for schema in "${schemas[@]}"; do
  schema_options+=("--schema=$schema")
done

pg_dump --dbname="$SOURCE_DATABASE_URL" --snapshot="$snapshot" --format=custom \
  "${schema_options[@]}" "${table_options[@]}" --file="$folder/database.dump"

printf '%s\n' 'commit;' '\quit' >&"$snapshot_input"
wait "$snapshot_process"

# pg_cron keeps its jobs in its own schema, which the dump leaves out: the
# extension owns that table. Without pg_cron this fails, and so does the backup.
"${query[@]}" --output="$folder/cron-jobs.sql" --command="
  select format('select cron.schedule(%L, %L, %L);', jobname, schedule, command)
  from cron.job
  where jobname is not null
  order by jobname"

"${query[@]}" --output="$folder/roles.txt" --command="
  select rolname from pg_roles where rolname !~ '^pg_' order by rolname"

if [[ ! -s "$folder/database.dump" ]]; then
  echo 'The dump is empty.' >&2
  exit 1
fi

echo "Dumped ${schemas[*]}: $(wc -c <"$folder/database.dump") bytes."
