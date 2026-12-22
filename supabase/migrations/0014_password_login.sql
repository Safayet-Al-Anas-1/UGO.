-- Student ID + password sign-in.
--
-- Passwords are never stored in this database. Supabase Auth keeps the bcrypt
-- hash in auth.users.encrypted_password; the app only calls
-- auth.signInWithPassword() and auth.updateUser({ password }). So no
-- password-hash column is added here — a plain-text or app-side hash column
-- would be a second, weaker copy of the same secret.
--
-- This migration adds what the login form needs:
--   1. public.login_lookup()  Student ID -> account email + status flags
--   2. public.forgot_lookup() phone number -> account email
--   3. profiles.department      collected on the new sign-up page
--   4. profiles.password_set_at when the student chose a password
--
-- Accounts created with only an email code have password_set_at = null, so the
-- app asks them to choose a password on their next sign-in.
--
-- Run with `npx supabase db push`, or paste into the dashboard SQL editor.

alter table public.profiles add column if not exists department text;
alter table public.profiles add column if not exists password_set_at timestamptz;

-- Login looks a student ID up on every attempt.
create index if not exists profiles_university_id_lower
  on public.profiles (lower(trim(university_id)));

-- Student ID -> email. Same information the public profile already exposes
-- (profiles are readable by everyone), plus the two flags the form needs.
create or replace function public.login_lookup(p_student_id text)
returns table (email text, active boolean, password_set boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.email,
         coalesce(u.email_confirmed_at is not null, false) as active,
         (p.password_set_at is not null) as password_set
  from public.profiles p
  join auth.users u on u.id = p.id
  where lower(trim(p.university_id)) = lower(trim(p_student_id))
  order by p.created_at
  limit 1;
$$;

revoke all on function public.login_lookup(text) from public;
grant execute on function public.login_lookup(text) to anon, authenticated;

-- Registered phone number -> email, for "Forgot password?".
create or replace function public.forgot_lookup(p_phone text)
returns table (email text, active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.email,
         coalesce(u.email_confirmed_at is not null, false) as active
  from public.profiles p
  join auth.users u on u.id = p.id
  where length(regexp_replace(p_phone, '\D', '', 'g')) >= 10
    and right(regexp_replace(p.phone, '\D', '', 'g'), 10)
      = right(regexp_replace(p_phone, '\D', '', 'g'), 10)
  order by p.created_at
  limit 1;
$$;

revoke all on function public.forgot_lookup(text) from public;
grant execute on function public.forgot_lookup(text) to anon, authenticated;
