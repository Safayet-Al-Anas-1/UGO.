-- 0010_rate_limits.sql
--
-- Per-user rate limits for the geocode / route Edge Functions. The functions run
-- with the service-role key, so buckets are counted here (one row per user and
-- bucket) and never trusted from the client.
--
-- Call from an Edge Function:
--   select * from public.consume_rate_limit(
--     p_user := '<auth uid>', p_bucket := 'geocode',
--     p_limit := 300, p_window_seconds := 3600
--   );
-- Returns allowed = true (and increments), or allowed = false with the number of
-- seconds to wait.

create table if not exists public.rate_limits (
  user_id      uuid        not null,
  bucket       text        not null,
  window_start timestamptz not null default now(),
  count        integer     not null default 0,
  primary key (user_id, bucket)
);

-- No policies: only the service role (Edge Functions) touches this table.
alter table public.rate_limits enable row level security;

create or replace function public.consume_rate_limit(
  p_user uuid,
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, retry_after integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now     timestamptz := now();
  v_start   timestamptz;
  v_count   integer;
  v_window  interval := make_interval(secs => greatest(1, p_window_seconds));
begin
  if p_user is null then
    return query select false, greatest(1, p_window_seconds);
    return;
  end if;

  insert into public.rate_limits (user_id, bucket, window_start, count)
  values (p_user, p_bucket, v_now, 0)
  on conflict (user_id, bucket) do nothing;

  select rl.window_start, rl.count
    into v_start, v_count
    from public.rate_limits rl
   where rl.user_id = p_user and rl.bucket = p_bucket
     for update;

  -- Window expired: start a fresh one.
  if v_start + v_window <= v_now then
    update public.rate_limits
       set window_start = v_now, count = 1
     where user_id = p_user and bucket = p_bucket;
    return query select true, 0;
    return;
  end if;

  if v_count >= greatest(1, p_limit) then
    return query
      select false,
             greatest(1, ceil(extract(epoch from (v_start + v_window - v_now))))::int;
    return;
  end if;

  update public.rate_limits
     set count = count + 1
   where user_id = p_user and bucket = p_bucket;

  return query select true, 0;
end;
$$;

revoke all on function public.consume_rate_limit(uuid, text, integer, integer) from public;
revoke all on function public.consume_rate_limit(uuid, text, integer, integer) from anon;
revoke all on function public.consume_rate_limit(uuid, text, integer, integer) from authenticated;
grant execute on function public.consume_rate_limit(uuid, text, integer, integer) to service_role;

-- Old rows are cheap to prune; run occasionally from a cron job if you like.
create index if not exists rate_limits_window_idx on public.rate_limits (window_start);
