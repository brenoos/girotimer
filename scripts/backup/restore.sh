#!/usr/bin/env bash
# Puts a backup made by dump.sh into a database.
#
#   TARGET_DATABASE_URL=… scripts/backup/restore.sh <folder of the backup>
#   TARGET_DATABASE_URL=… scripts/backup/restore.sh --data-only <folder of the backup>
#
# The address comes only from the environment, never from an argument, and is
# never printed. Needs the tools of the Postgres version that made the dump, or
# newer (psql, pg_restore).
#
# Without options it rebuilds everything in an EMPTY Postgres, as a superuser:
# the four schemas with their tables, functions, owners and grants, and the
# data. It is how the backup workflow proves each dump, in a database thrown
# away afterwards. pg_cron isn't there, so cron-jobs.sql is not run.
#
# With --data-only it fills a new Supabase project that already has the
# migrations of supabase/migrations: only the rows of auth.users,
# auth.identities, sync.accounts and sync.rows, in one transaction. Whoever was
# signed in signs in again (sessions are not restored). Then schedule the jobs
# again by running cron-jobs.sql (docs/SUPABASE.md).
set -euo pipefail

mode=full
if [[ "${1:-}" == '--data-only' ]]; then
  mode=data
  shift
fi

: "${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL to the address of the database to fill}"
folder="${1:?Usage: restore.sh [--data-only] <folder of the backup>}"

for name in database.dump cron-jobs.sql roles.txt manifest.json; do
  if [[ ! -f "$folder/$name" ]]; then
    echo "The backup has no $name." >&2
    exit 1
  fi
done

query=(
  psql --dbname="$TARGET_DATABASE_URL" --no-psqlrc --quiet --tuples-only --no-align
  --set=ON_ERROR_STOP=1
)

if [[ "$mode" == data ]]; then
  # In this order, so every row finds the account it points to; pg_restore
  # alone doesn't sort a data-only restore. All of it in one transaction.
  {
    for table in auth.users auth.identities sync.accounts sync.rows; do
      pg_restore --data-only --no-owner --no-privileges \
        --schema="${table%%.*}" --table="${table#*.}" --file=- "$folder/database.dump"
    done
  } | "${query[@]}" --single-transaction
  echo 'Restored the rows of auth.users, auth.identities, sync.accounts and sync.rows.'
  exit 0
fi

# The roles Supabase has and a plain Postgres doesn't: the dump names them as
# owners and in grants. They can't sign in here.
while IFS= read -r role; do
  [[ -z "$role" ]] && continue
  "${query[@]}" --set=role="$role" <<'SQL'
select format('create role %I nologin', :'role')
where not exists (select from pg_roles where rolname = :'role')
\gexec
SQL
done <"$folder/roles.txt"

# The dump creates `public` itself. Dropping the one every new database has
# fails if anything is in it, so a database in use is never overwritten.
"${query[@]}" --command='drop schema if exists public'

pg_restore --dbname="$TARGET_DATABASE_URL" --single-transaction --exit-on-error \
  "$folder/database.dump"

echo 'Restored the whole dump.'
