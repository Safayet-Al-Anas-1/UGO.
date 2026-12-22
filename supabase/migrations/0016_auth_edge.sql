-- Server-side Student ID login and password reset (Edge Functions `login` and
-- `reset-password`).
--
-- Nothing here is callable by the app. Every function is REVOKEd from anon and
-- authenticated and granted to service_role only, because only the Edge
-- Functions hold the service role key.
--
-- Run with `npx supabase db push`, or paste into the dashboard SQL editor.

-- ---- Rate limits -----------------------------------------------------------
-- Failed logins and password resets are counted on the server, so clearing the
-- browser or changing device does not reset the count. The bucket name is a
-- SHA-256 hash built by the Edge Function; no raw Student ID, email, phone or
-- IP address is stored here.
create table if not exists public.auth_rate_limits (
  bucket       text        primary key,
  window_start timestamptz not null default now(),
  count        integer     not null default 0
);

alter table public.auth_rate_limits enable row level security;
-- No policies: service_role only, and it bypasses RLS.

-- Peek (p_increment = false) or count one attempt (p_increment = true).
-- Returns allowed = false with the seconds to wait once the window is full.
create or replace function public.consume_auth_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer,
  p_increment boolean
)
returns table (allowed boolean, retry_after integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now    timestamptz := now();
  v_start  timestamptz;
  v_count  integer;
  v_window interval := make_interval(secs => greatest(1, p_window_seconds));
begin
  if p_bucket is null or length(p_bucket) = 0 then
    return query select false, greatest(1, p_window_seconds);
    return;
  end if;

  insert into public.auth_rate_limits (bucket, window_start, count)
  values (p_bucket, v_now, 0)
  on conflict (bucket) do nothing;

  select rl.window_start, rl.count
    into v_start, v_count
    from public.auth_rate_limits rl
   where rl.bucket = p_bucket
     for update;

  -- Window finished: start a new one, counting this attempt only if asked.
  if v_start + v_window <= v_now then
    update public.auth_rate_limits
       set window_start = v_now,
           count = case when p_increment then 1 else 0 end
     where bucket = p_bucket;
    return query select true, 0;
    return;
  end if;

  if v_count >= greatest(1, p_limit) then
    return query
      select false,
             greatest(1, ceil(extract(epoch from (v_start + v_window - v_now))))::int;
    return;
  end if;

  if p_increment then
    update public.auth_rate_limits
       set count = count + 1
     where bucket = p_bucket;
  end if;

  return query select true, 0;
end;
$$;

revoke all on function public.consume_auth_limit(text, integer, integer, boolean) from public;
revoke all on function public.consume_auth_limit(text, integer, integer, boolean) from anon;
revoke all on function public.consume_auth_limit(text, integer, integer, boolean) from authenticated;
grant execute on function public.consume_auth_limit(text, integer, integer, boolean) to service_role;

-- A successful login drops that Student ID's failure count.
create or replace function public.clear_auth_limit(p_bucket text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.auth_rate_limits where bucket = p_bucket;
$$;

revoke all on function public.clear_auth_limit(text) from public;
revoke all on function public.clear_auth_limit(text) from anon;
revoke all on function public.clear_auth_limit(text) from authenticated;
grant execute on function public.clear_auth_limit(text) to service_role;

-- ---- Account lookup -------------------------------------------------------

-- Student ID -> the account behind it. Returns the email only to the server,
-- which needs it to sign in; the app never sees it.
create or replace function public.auth_account_for_student_id(p_student_id text)
returns table (id uuid, email text, active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         p.email,
         coalesce(u.email_confirmed_at is not null, false) as active
  from public.profiles p
  join auth.users u on u.id = p.id
  where lower(btrim(p.university_id)) = lower(btrim(p_student_id))
  order by p.created_at
  limit 1;
$$;

revoke all on function public.auth_account_for_student_id(text) from public;
revoke all on function public.auth_account_for_student_id(text) from anon;
revoke all on function public.auth_account_for_student_id(text) from authenticated;
grant execute on function public.auth_account_for_student_id(text) to service_role;

-- The contact details a password reset compares against (never sent to the app).
create or replace function public.auth_contact_for_user(p_user uuid)
returns table (email text, phone text, student_id text, active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.email,
         p.phone,
         p.university_id,
         coalesce(u.email_confirmed_at is not null, false) as active
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = p_user;
$$;

revoke all on function public.auth_contact_for_user(uuid) from public;
revoke all on function public.auth_contact_for_user(uuid) from anon;
revoke all on function public.auth_contact_for_user(uuid) from authenticated;
grant execute on function public.auth_contact_for_user(uuid) to service_role;

-- ---- Session revocation ---------------------------------------------------

-- Ends every session of one account, so a password reset logs out the devices
-- that were already signed in. The GoTrue admin API can end one session, not
-- all of them, so the refresh tokens and sessions are deleted here.
create or replace function public.revoke_user_sessions(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    delete from auth.sessions where user_id = p_user;
  exception when others then
    null; -- A missing table or a cascade must not fail the reset.
  end;
  begin
    delete from auth.refresh_tokens where user_id = p_user::text;
  exception when others then
    null;
  end;
end;
$$;

revoke all on function public.revoke_user_sessions(uuid) from public;
revoke all on function public.revoke_user_sessions(uuid) from anon;
revoke all on function public.revoke_user_sessions(uuid) from authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;
