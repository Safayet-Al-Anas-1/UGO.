-- Email verification for @ulab.edu.bd addresses.
--
-- The Edge Function `email-verification` never generates or compares codes
-- itself for anything secret: these SECURITY DEFINER functions own code
-- generation (pgcrypto CSPRNG), storage (salted HMAC only, never plaintext),
-- expiry, one-time use, attempt limits and rate limits. The function only
-- emails the plaintext code that the RPC hands back for that single request.
--
-- All three tables are backend-only: RLS is enabled with no policies and every
-- privilege is revoked from anon/authenticated, so the app cannot read hashes,
-- events or the verified list through PostgREST.

create extension if not exists pgcrypto;

create table if not exists public.email_verification_codes (
  email       text primary key,
  code_hash   text not null,
  salt        text not null,
  attempts    integer not null default 0,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create table if not exists public.email_verification_events (
  id          bigserial primary key,
  email       text not null,
  device_id   text,
  ip          text,
  event       text not null check (event in ('request', 'failed', 'verified')),
  created_at  timestamptz not null default now()
);

create table if not exists public.verified_emails (
  email        text primary key,
  verified_at  timestamptz not null default now()
);

create index if not exists email_verification_events_email_idx
  on public.email_verification_events (email, created_at desc);
create index if not exists email_verification_events_device_idx
  on public.email_verification_events (device_id, created_at desc);
create index if not exists email_verification_events_ip_idx
  on public.email_verification_events (ip, created_at desc);

alter table public.email_verification_codes enable row level security;
alter table public.email_verification_events enable row level security;
alter table public.verified_emails enable row level security;

revoke all on public.email_verification_codes from anon, authenticated;
revoke all on public.email_verification_events from anon, authenticated;
revoke all on public.verified_emails from anon, authenticated;
revoke all on sequence public.email_verification_events_id_seq from anon, authenticated;

-- Limits mirrored in lib/verificationRules.ts.
create or replace function public.request_email_verification(
  p_email text,
  p_device text default null,
  p_ip text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email          text := lower(btrim(coalesce(p_email, '')));
  v_code           text;
  v_salt           text;
  v_hash           text;
  v_bytes          bytea;
  v_existing_at    timestamptz;
  v_email_requests integer;
  v_device_reqs    integer;
  v_ip_reqs        integer;
  v_retry_after    integer;
begin
  -- Exact campus suffix on a normalised address.
  if v_email !~ '^[^[:space:]@]+@ulab\.edu\.bd$' then
    return jsonb_build_object('status', 'invalid_domain');
  end if;

  -- Serialise concurrent requests for the same address / device so the
  -- counters cannot be raced past their limits.
  perform pg_advisory_xact_lock(hashtext(v_email));

  delete from public.email_verification_events
   where created_at < now() - interval '2 hours';

  select count(*) into v_email_requests
    from public.email_verification_events
   where email = v_email and event = 'request'
     and created_at > now() - interval '1 hour';
  if v_email_requests >= 3 then
    select ceil(extract(epoch from (min(created_at) + interval '1 hour' - now())))::int
      into v_retry_after
      from public.email_verification_events
     where email = v_email and event = 'request'
       and created_at > now() - interval '1 hour';
    return jsonb_build_object('status', 'rate_limited', 'retry_after', greatest(v_retry_after, 1));
  end if;

  if p_device is not null then
    select count(*) into v_device_reqs
      from public.email_verification_events
     where device_id = p_device and event = 'request'
       and created_at > now() - interval '1 hour';
    if v_device_reqs >= 6 then
      select ceil(extract(epoch from (min(created_at) + interval '1 hour' - now())))::int
        into v_retry_after
        from public.email_verification_events
       where device_id = p_device and event = 'request'
         and created_at > now() - interval '1 hour';
      return jsonb_build_object('status', 'rate_limited', 'retry_after', greatest(v_retry_after, 1));
    end if;
  end if;

  if p_ip is not null then
    select count(*) into v_ip_reqs
      from public.email_verification_events
     where ip = p_ip and event = 'request'
       and created_at > now() - interval '1 hour';
    if v_ip_reqs >= 12 then
      select ceil(extract(epoch from (min(created_at) + interval '1 hour' - now())))::int
        into v_retry_after
        from public.email_verification_events
       where ip = p_ip and event = 'request'
         and created_at > now() - interval '1 hour';
      return jsonb_build_object('status', 'rate_limited', 'retry_after', greatest(v_retry_after, 1));
    end if;
  end if;

  -- 60 second resend cooldown while a fresh code is still pending.
  select created_at into v_existing_at
    from public.email_verification_codes
   where email = v_email;
  if v_existing_at is not null and v_existing_at > now() - interval '60 seconds' then
    v_retry_after := greatest(
      ceil(extract(epoch from (v_existing_at + interval '60 seconds' - now())))::int,
      1
    );
    return jsonb_build_object('status', 'rate_limited', 'retry_after', v_retry_after);
  end if;

  -- 6-digit code from the platform CSPRNG.
  v_bytes := gen_random_bytes(4);
  v_code := lpad((
    (get_byte(v_bytes, 0)::bigint * 16777216
     + get_byte(v_bytes, 1)::bigint * 65536
     + get_byte(v_bytes, 2)::bigint * 256
     + get_byte(v_bytes, 3)::bigint) % 1000000
  )::text, 6, '0');
  v_salt := encode(gen_random_bytes(16), 'hex');
  v_hash := encode(hmac(v_code, v_salt, 'sha256'), 'hex');

  -- A new code invalidates every earlier code for this address.
  insert into public.email_verification_codes (email, code_hash, salt, attempts, created_at, expires_at)
  values (v_email, v_hash, v_salt, 0, now(), now() + interval '10 minutes')
  on conflict (email) do update
    set code_hash = excluded.code_hash,
        salt = excluded.salt,
        attempts = 0,
        created_at = excluded.created_at,
        expires_at = excluded.expires_at;

  insert into public.email_verification_events (email, device_id, ip, event)
  values (v_email, p_device, p_ip, 'request');

  -- The plaintext code is returned once so the caller can email it; it is
  -- never stored.
  return jsonb_build_object('status', 'sent', 'code', v_code, 'retry_after', 60);
end;
$$;

create or replace function public.confirm_email_verification(
  p_email text,
  p_code text,
  p_device text default null,
  p_ip text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_code    text := btrim(coalesce(p_code, ''));
  v_row     public.email_verification_codes%rowtype;
  v_attempts integer;
begin
  if v_email !~ '^[^[:space:]@]+@ulab\.edu\.bd$' then
    return jsonb_build_object('status', 'invalid_domain');
  end if;

  perform pg_advisory_xact_lock(hashtext(v_email));

  select * into v_row
    from public.email_verification_codes
   where email = v_email;
  if not found then
    return jsonb_build_object('status', 'no_code');
  end if;

  if v_row.attempts >= 5 then
    delete from public.email_verification_codes where email = v_email;
    return jsonb_build_object('status', 'too_many_attempts');
  end if;

  if v_row.expires_at <= now() then
    delete from public.email_verification_codes where email = v_email;
    return jsonb_build_object('status', 'expired');
  end if;

  if v_code !~ '^[0-9]{6}$'
     or encode(hmac(v_code, v_row.salt, 'sha256'), 'hex') <> v_row.code_hash then
    v_attempts := v_row.attempts + 1;
    insert into public.email_verification_events (email, device_id, ip, event)
    values (v_email, p_device, p_ip, 'failed');

    if v_attempts >= 5 then
      -- Five wrong tries burn the code; a new one has to be requested.
      delete from public.email_verification_codes where email = v_email;
      return jsonb_build_object('status', 'too_many_attempts');
    end if;

    update public.email_verification_codes
       set attempts = v_attempts
     where email = v_email;
    return jsonb_build_object('status', 'incorrect');
  end if;

  -- One successful use consumes the code for good.
  delete from public.email_verification_codes where email = v_email;
  insert into public.verified_emails (email) values (v_email)
  on conflict (email) do nothing;
  insert into public.email_verification_events (email, device_id, ip, event)
  values (v_email, p_device, p_ip, 'verified');

  return jsonb_build_object('status', 'verified');
end;
$$;

-- Called by the Edge Function when the mail provider rejects the send, so the
-- cooldown does not lock the user out of an email that never arrived.
create or replace function public.rollback_email_verification(p_email text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_email !~ '^[^[:space:]@]+@ulab\.edu\.bd$' then
    return;
  end if;

  delete from public.email_verification_codes where email = v_email;
  delete from public.email_verification_events
   where id = (
     select id from public.email_verification_events
      where email = v_email and event = 'request'
      order by id desc
      limit 1
   );
end;
$$;

revoke all on function public.request_email_verification(text, text, text) from public, anon, authenticated;
revoke all on function public.confirm_email_verification(text, text, text, text) from public, anon, authenticated;
revoke all on function public.rollback_email_verification(text) from public, anon, authenticated;

grant execute on function public.request_email_verification(text, text, text) to service_role;
grant execute on function public.confirm_email_verification(text, text, text, text) to service_role;
grant execute on function public.rollback_email_verification(text) to service_role;
