-- Asking for a code creates the account before the code is typed. Accounts
-- that were never confirmed are removed after a week, so bots can't pile up.

create function sync.remove_unconfirmed_accounts() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  removed integer;
begin
  delete from auth.users
  where users.email_confirmed_at is null
    and users.last_sign_in_at is null
    and users.created_at < now() - interval '7 days';
  get diagnostics removed = row_count;
  return removed;
end
$$;

revoke execute on function sync.remove_unconfirmed_accounts() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule(
  'remove-unconfirmed-accounts', '30 4 * * *', 'select sync.remove_unconfirmed_accounts()'
);
