-- Server-side half of the campus email rule.
--
-- 1. Only @ulab.edu.bd addresses may exist in auth.users (insert and email
--    updates). This runs for every signup path — the app, the dashboard's
--    "Add user" button and any direct auth call — so the client check in
--    lib/email.ts is convenience, not security.
-- 2. public.email_confirmed() lets RLS policies require a confirmed address.
--
-- Run with `npx supabase db push`, or paste into the dashboard SQL editor.
-- The SQL editor runs as `postgres`, which owns auth.users and is the only role
-- allowed to create this trigger; the anon/authenticated roles cannot.

create or replace function public.enforce_ulab_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or new.email !~* '^[^[:space:]@]+@ulab\.edu\.bd$' then
    raise exception using
      errcode = 'check_violation',
      message = 'Only @ulab.edu.bd email addresses can be used with Ugo!.',
      hint = 'Sign up with your university address.';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_ulab_email() from public;

drop trigger if exists ulab_email_only on auth.users;
create trigger ulab_email_only
  before insert or update of email on auth.users
  for each row execute function public.enforce_ulab_email();

-- Rejecting a phone-only signup (no email column) is intentional: the app only
-- offers campus email. Drop the trigger if phone auth is ever enabled.

-- Confirmed-email gate for RLS. Use it in every policy that stores user data:
--
--   create policy "own rows" on public.rides
--     for select using (public.email_confirmed() and auth.uid() = user_id);
--
-- An unconfirmed session then reads and writes nothing, even if it somehow
-- reached a screen. The app blocks those sessions too (app/_layout.tsx).
create or replace function public.email_confirmed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select u.email_confirmed_at is not null from auth.users u where u.id = auth.uid()),
    false
  );
$$;

revoke all on function public.email_confirmed() from public;
grant execute on function public.email_confirmed() to authenticated;
