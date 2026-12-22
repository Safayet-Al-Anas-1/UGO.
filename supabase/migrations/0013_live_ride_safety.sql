-- Live ride tracking, ride start, route-deviation alerts and ride safety.
--
-- What this adds
--   1. Ride fields: planned route polyline, started_at/started_by, flagged, and
--      the deviation bookkeeping counters.
--   2. `in_progress` as a ride status (the driver tapped "Start ride").
--   3. `ride_live_positions`  — the latest position per party (one row each).
--   4. `ride_location_trail`  — the short trail used for route checks; deleted
--      when the ride ends and in any case after 24 h.
--   5. `ride_safety_events`   — append-only: deviations, "I'm OK", "Danger",
--      no-response escalations, re-routes, completion.
--   6. Server functions that enforce the rules (who may start a ride, who may
--      publish, rate limits, deviation detection, safety responses).
--   7. RLS: only the two people on that ride may read or write its positions
--      and events; admins may read all of it; nobody may update or delete an
--      event.
--
-- Thresholds mirror config/safety.ts:
--   * 150 m off the planned route, 3 consecutive readings (≈15 s at 4 s cadence)
--   * readings worse than 50 m accuracy are ignored
--   * nothing is judged in the first 30 s; 2 minute cooldown after an alert;
--     at most 6 alerts per ride
--   * 30 location writes per user per ride per minute
--   * trail retained 24 h maximum
--
-- Apply with:  supabase db push --remote

begin;

-- ---------------------------------------------------------------- 1. columns

alter table public.profiles
  add column if not exists emergency_contact_name text,
  add column if not exists emergency_contact_phone text;

alter table public.requests
  add column if not exists route_polyline jsonb,
  add column if not exists started_at timestamptz,
  add column if not exists started_by uuid references public.profiles(id) on delete set null,
  add column if not exists flagged boolean not null default false,
  add column if not exists flag_reason text,
  add column if not exists deviation_streak int not null default 0,
  add column if not exists deviation_alert_at timestamptz,
  add column if not exists arrived_at timestamptz,
  add column if not exists ended_early boolean not null default false,
  add column if not exists end_reason text;

-- `in_progress`: the driver started the ride and the planned route is followed.
alter table public.requests drop constraint if exists requests_status_check;
alter table public.requests
  add constraint requests_status_check
  check (status in (
    'open', 'taken', 'on_the_way', 'picked_up', 'in_progress',
    'completed', 'cancelled', 'expired'
  ));

create index if not exists requests_flagged_idx on public.requests(flagged) where flagged;

-- ---------------------------------------------------------------- 2. tables

create table if not exists public.ride_live_positions (
  request_id uuid not null references public.requests(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('requester', 'acceptor')),
  lat double precision not null,
  lng double precision not null,
  accuracy double precision,
  speed double precision,
  heading double precision,
  sharing boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (request_id, user_id)
);

create table if not exists public.ride_location_trail (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('requester', 'acceptor')),
  lat double precision not null,
  lng double precision not null,
  accuracy double precision,
  recorded_at timestamptz not null default now()
);

create index if not exists ride_location_trail_request_idx
  on public.ride_location_trail(request_id, recorded_at desc);
create index if not exists ride_location_trail_user_idx
  on public.ride_location_trail(user_id, recorded_at desc);

create table if not exists public.ride_safety_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  kind text not null check (kind in (
    'started', 'deviation', 'ok', 'danger', 'share_stopped',
    'report', 'no_response', 'reroute', 'completed'
  )),
  actor_id uuid references public.profiles(id) on delete set null,
  role text check (role in ('requester', 'acceptor')),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists ride_safety_events_request_idx
  on public.ride_safety_events(request_id, created_at desc);

-- ------------------------------------------------------- 3. authorization helpers

create or replace function public.is_ride_participant(p_request uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.requests r
     where r.id = p_request
       and (r.requester_id = auth.uid() or r.acceptor_id = auth.uid())
  );
$$;

create or replace function public.is_ride_driver(p_request uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.requests r
     where r.id = p_request and r.acceptor_id = auth.uid()
  );
$$;

-- Only an ID-approved student may drive (mirrors the client rule).
create or replace function public.is_approved_driver(p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.verifications v
     where v.user_id = p_user and v.status = 'approved'
  );
$$;

create or replace function public.ride_is_sharing(p_status text)
returns boolean language sql immutable as $$
  select p_status in ('taken', 'on_the_way', 'in_progress', 'picked_up');
$$;

-- Distance in metres from a point to the nearest segment of a route polyline.
-- The polyline is stored as [{"lat":..,"lng":..}, ...] (same shape as the app).
create or replace function public.route_distance_m(
  p_lat double precision,
  p_lng double precision,
  p_route jsonb
) returns double precision
language plpgsql immutable
as $$
declare
  n int := coalesce(jsonb_array_length(p_route), 0);
  best double precision := 1e18;
  i int;
  a_x double precision; a_y double precision;
  b_x double precision; b_y double precision;
  q_x double precision; q_y double precision;
  d_x double precision; d_y double precision;
  t double precision; d double precision;
  k double precision := cos(radians(p_lat)) * 111320.0;
begin
  if n = 0 then
    return 1e18;
  end if;

  q_x := p_lng * k;
  q_y := p_lat * 110574.0;

  a_x := (p_route -> 0 ->> 'lng')::double precision * k;
  a_y := (p_route -> 0 ->> 'lat')::double precision * 110574.0;
  if n = 1 then
    return sqrt((q_x - a_x) ^ 2 + (q_y - a_y) ^ 2);
  end if;

  for i in 0 .. n - 2 loop
    a_x := (p_route -> i ->> 'lng')::double precision * k;
    a_y := (p_route -> i ->> 'lat')::double precision * 110574.0;
    b_x := (p_route -> (i + 1) ->> 'lng')::double precision * k;
    b_y := (p_route -> (i + 1) ->> 'lat')::double precision * 110574.0;
    d_x := b_x - a_x;
    d_y := b_y - a_y;
    if d_x = 0 and d_y = 0 then
      d := sqrt((q_x - a_x) ^ 2 + (q_y - a_y) ^ 2);
    else
      t := ((q_x - a_x) * d_x + (q_y - a_y) * d_y) / (d_x * d_x + d_y * d_y);
      t := greatest(0, least(1, t));
      d := sqrt((q_x - (a_x + t * d_x)) ^ 2 + (q_y - (a_y + t * d_y)) ^ 2);
    end if;
    if d < best then
      best := d;
    end if;
  end loop;

  return best;
end;
$$;

-- ------------------------------------------------------------- 4. RLS

alter table public.ride_live_positions enable row level security;
alter table public.ride_location_trail enable row level security;
alter table public.ride_safety_events enable row level security;

drop policy if exists "live positions read parties" on public.ride_live_positions;
create policy "live positions read parties" on public.ride_live_positions
  for select using (public.is_ride_participant(request_id) or is_admin());

drop policy if exists "live positions insert self" on public.ride_live_positions;
create policy "live positions insert self" on public.ride_live_positions
  for insert with check (user_id = (select auth.uid()) and public.is_ride_participant(request_id));

drop policy if exists "live positions update self" on public.ride_live_positions;
create policy "live positions update self" on public.ride_live_positions
  for update using (user_id = (select auth.uid()) and public.is_ride_participant(request_id));

drop policy if exists "live positions delete self" on public.ride_live_positions;
create policy "live positions delete self" on public.ride_live_positions
  for delete using (user_id = (select auth.uid()));

drop policy if exists "trail read parties" on public.ride_location_trail;
create policy "trail read parties" on public.ride_location_trail
  for select using (public.is_ride_participant(request_id) or is_admin());

drop policy if exists "trail insert self" on public.ride_location_trail;
create policy "trail insert self" on public.ride_location_trail
  for insert with check (user_id = (select auth.uid()) and public.is_ride_participant(request_id));

drop policy if exists "safety events read parties" on public.ride_safety_events;
create policy "safety events read parties" on public.ride_safety_events
  for select using (public.is_ride_participant(request_id) or is_admin());

drop policy if exists "safety events insert parties" on public.ride_safety_events;
create policy "safety events insert parties" on public.ride_safety_events
  for insert with check (actor_id = (select auth.uid()) and public.is_ride_participant(request_id));

-- Append-only: no update or delete policy exists, and the privilege is removed.
revoke update, delete on public.ride_safety_events from authenticated;
revoke delete on public.ride_location_trail from authenticated;

-- ------------------------------------------------------------- 5. functions

-- Driver starts the ride. Only the assigned driver, only before completion,
-- only with an approved student ID.
create or replace function public.start_ride(p_request uuid, p_route jsonb default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  req public.requests%rowtype;
  me uuid := auth.uid();
begin
  if me is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;
  select * into req from public.requests where id = p_request for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if req.acceptor_id is distinct from me then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;
  if not public.is_approved_driver(me) then
    return jsonb_build_object('ok', false, 'reason', 'not_verified');
  end if;
  if req.status not in ('taken', 'on_the_way', 'picked_up') then
    return jsonb_build_object('ok', false, 'reason', 'state');
  end if;

  update public.requests
     set status = 'in_progress',
         started_at = now(),
         started_by = me,
         route_polyline = coalesce(p_route, route_polyline),
         deviation_streak = 0,
         deviation_alert_at = null
   where id = p_request;

  insert into public.ride_safety_events (request_id, kind, actor_id, role)
  values (p_request, 'started', me, 'acceptor');

  return jsonb_build_object('ok', true);
end;
$$;

-- Both parties publish their position while the ride is active.
create or replace function public.ride_publish_location(
  p_request uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuracy double precision default null,
  p_speed double precision default null,
  p_heading double precision default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  req public.requests%rowtype;
  me uuid := auth.uid();
  my_role text;
  recent_writes int;
  dist_m double precision;
  streak int;
  alerts int;
begin
  if me is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select * into req from public.requests where id = p_request for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if req.requester_id = me then
    my_role := 'requester';
  elsif req.acceptor_id = me then
    my_role := 'acceptor';
  else
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;
  if not public.ride_is_sharing(req.status) then
    return jsonb_build_object('ok', false, 'reason', 'inactive');
  end if;

  -- Only a good fix is stored.
  if p_accuracy is null or p_accuracy <= 0 or p_accuracy > 50 then
    return jsonb_build_object('ok', false, 'reason', 'accuracy');
  end if;

  -- Rate limit per user per ride: 30 writes a minute.
  select count(*) into recent_writes
    from public.ride_location_trail
   where request_id = p_request and user_id = me
     and recorded_at > now() - interval '1 minute';
  if recent_writes >= 30 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;

  insert into public.ride_live_positions as p
    (request_id, user_id, role, lat, lng, accuracy, speed, heading, sharing, updated_at)
  values (p_request, me, my_role, p_lat, p_lng, p_accuracy, p_speed, p_heading, true, now())
  on conflict (request_id, user_id) do update
    set lat = excluded.lat,
        lng = excluded.lng,
        accuracy = excluded.accuracy,
        speed = excluded.speed,
        heading = excluded.heading,
        sharing = true,
        updated_at = now();

  insert into public.ride_location_trail (request_id, user_id, role, lat, lng, accuracy)
  values (p_request, me, my_role, p_lat, p_lng, p_accuracy);

  -- Keep the ride row in step for existing map/admin views.
  if my_role = 'acceptor' then
    update public.requests set acceptor_lat = p_lat, acceptor_lng = p_lng where id = p_request;
  end if;

  -- Route deviation, judged only while the ride is in progress.
  if req.status = 'in_progress'
     and my_role = 'acceptor'
     and jsonb_array_length(coalesce(req.route_polyline, '[]'::jsonb)) >= 2
     and (req.started_at is null or now() - req.started_at > interval '30 seconds') then

    dist_m := public.route_distance_m(p_lat, p_lng, req.route_polyline);

    if dist_m > 150 then
      streak := req.deviation_streak + 1;
    else
      streak := 0;
    end if;

    select count(*) into alerts
      from public.ride_safety_events
     where request_id = p_request and kind = 'deviation';

    if streak >= 3
       and alerts < 6
       and (req.deviation_alert_at is null or now() - req.deviation_alert_at > interval '2 minutes') then
      update public.requests
         set deviation_streak = 0, deviation_alert_at = now()
       where id = p_request;
      insert into public.ride_safety_events (request_id, kind, actor_id, role, note)
      values (p_request, 'deviation', me, my_role, round(dist_m)::text || ' m off the planned route');
      return jsonb_build_object('ok', true, 'alerted', true);
    end if;

    update public.requests set deviation_streak = streak where id = p_request;
  end if;

  return jsonb_build_object('ok', true, 'alerted', false);
end;
$$;

-- "I'm OK, thank you" / "Danger" from either party. Appends an event only.
create or replace function public.ride_respond_safety(p_request uuid, p_response text, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  req public.requests%rowtype;
  me uuid := auth.uid();
  my_role text;
begin
  if p_response not in ('ok', 'danger') then
    return jsonb_build_object('ok', false, 'reason', 'bad_response');
  end if;
  select * into req from public.requests where id = p_request;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if req.requester_id = me then
    my_role := 'requester';
  elsif req.acceptor_id = me then
    my_role := 'acceptor';
  else
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;

  insert into public.ride_safety_events (request_id, kind, actor_id, role, note)
  values (p_request, p_response, me, my_role, p_note);

  if p_response = 'danger' then
    update public.requests set flagged = true, flag_reason = coalesce(flag_reason, 'safety_alert')
     where id = p_request;
  end if;

  return jsonb_build_object('ok', true, 'flagged', p_response = 'danger');
end;
$$;

-- Nobody answered within 60 s: re-send once and log it for review.
create or replace function public.ride_escalate_safety(p_request uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  req public.requests%rowtype;
  last_alert timestamptz;
  answered boolean;
  escalated boolean;
begin
  if not public.is_ride_participant(p_request) and not is_admin() then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;
  select * into req from public.requests where id = p_request;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  select max(created_at) into last_alert
    from public.ride_safety_events where request_id = p_request and kind = 'deviation';
  if last_alert is null then
    return jsonb_build_object('ok', false, 'reason', 'no_alert');
  end if;

  select exists (
    select 1 from public.ride_safety_events
     where request_id = p_request and kind in ('ok', 'danger') and created_at > last_alert
  ) into answered;
  if answered then
    return jsonb_build_object('ok', false, 'reason', 'answered');
  end if;

  if now() - last_alert < interval '60 seconds' then
    return jsonb_build_object('ok', false, 'reason', 'too_soon');
  end if;

  select exists (
    select 1 from public.ride_safety_events
     where request_id = p_request and kind = 'no_response' and created_at > last_alert
  ) into escalated;
  if escalated then
    return jsonb_build_object('ok', false, 'reason', 'already');
  end if;

  insert into public.ride_safety_events (request_id, kind, note)
  values (p_request, 'no_response', 'No response within 60 s');
  return jsonb_build_object('ok', true);
end;
$$;

-- Stop sharing: drop my live row and mark it on the ride's audit trail.
create or replace function public.ride_stop_sharing(p_request uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_role text;
  req public.requests%rowtype;
begin
  select * into req from public.requests where id = p_request;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if req.requester_id = me then
    my_role := 'requester';
  elsif req.acceptor_id = me then
    my_role := 'acceptor';
  else
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;

  delete from public.ride_live_positions where request_id = p_request and user_id = me;
  insert into public.ride_safety_events (request_id, kind, actor_id, role)
  values (p_request, 'share_stopped', me, my_role);
  return jsonb_build_object('ok', true);
end;
$$;

-- Re-route after "I'm OK": replace the planned route with the new one.
create or replace function public.ride_update_route(p_request uuid, p_route jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_role text;
begin
  if not public.is_ride_participant(p_request) then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;
  my_role := case when public.is_ride_driver(p_request) then 'acceptor' else 'requester' end;
  update public.requests
     set route_polyline = p_route, deviation_streak = 0, deviation_alert_at = null
   where id = p_request and status = 'in_progress';
  insert into public.ride_safety_events (request_id, kind, actor_id, role, note)
  values (p_request, 'reroute', me, my_role, 'New route shown');
  return jsonb_build_object('ok', true);
end;
$$;

-- Completion: location sharing stops here. Billing runs exactly as it does for
-- any other completed ride (the existing completion path/triggers), so this
-- function only flips the status and removes the live data.
create or replace function public.complete_ride(p_request uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  req public.requests%rowtype;
  me uuid := auth.uid();
  my_role text;
begin
  select * into req from public.requests where id = p_request for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if req.requester_id = me then
    my_role := 'requester';
  elsif req.acceptor_id = me then
    my_role := 'acceptor';
  else
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;
  if req.status not in ('in_progress', 'picked_up') then
    return jsonb_build_object('ok', false, 'reason', 'state');
  end if;

  update public.requests
     set status = 'completed', completed_at = now(), arrived_at = now(),
         ended_early = false, end_reason = null
   where id = p_request;

  insert into public.ride_safety_events (request_id, kind, actor_id, role, note)
  values (p_request, 'completed', me, my_role, 'Arrived at destination');

  delete from public.ride_live_positions where request_id = p_request;
  delete from public.ride_location_trail where request_id = p_request;

  return jsonb_build_object('ok', true);
end;
$$;

-- One read for the ride screen: positions, trail, events and any open alert.
create or replace function public.ride_live_state(p_request uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  req public.requests%rowtype;
  sharing boolean;
  positions jsonb;
  trail jsonb;
  events jsonb;
  alert jsonb;
  last_alert timestamptz;
  answered boolean;
begin
  if not public.is_ride_participant(p_request) and not is_admin() then
    return jsonb_build_object('ok', false);
  end if;
  select * into req from public.requests where id = p_request;
  if not found then
    return jsonb_build_object('ok', false);
  end if;

  sharing := public.ride_is_sharing(req.status);

  select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) into positions
    from public.ride_live_positions p
   where p.request_id = p_request and sharing;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.recorded_at), '[]'::jsonb) into trail
    from (
      select * from public.ride_location_trail
       where request_id = p_request order by recorded_at desc limit 120
    ) t
   where sharing;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at), '[]'::jsonb) into events
    from public.ride_safety_events e
   where e.request_id = p_request;

  select max(created_at) into last_alert
    from public.ride_safety_events where request_id = p_request and kind = 'deviation';

  if last_alert is not null and sharing then
    select exists (
      select 1 from public.ride_safety_events
       where request_id = p_request and kind in ('ok', 'danger') and created_at > last_alert
    ) into answered;
    if not answered then
      alert := jsonb_build_object('at', last_alert, 'respondedByMe', false, 'respondedByOther', false);
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'positions', positions,
    'trail', trail,
    'events', events,
    'alert', alert,
    'sharing', sharing
  );
end;
$$;

-- Trail retention: rows go when a ride ends, and never live past 24 hours.
create or replace function public.purge_ride_trails()
returns int
language plpgsql security definer set search_path = public
as $$
declare
  removed int;
begin
  delete from public.ride_location_trail where recorded_at < now() - interval '24 hours';
  get diagnostics removed = row_count;
  delete from public.ride_live_positions
   where updated_at < now() - interval '24 hours'
      or request_id in (
        select id from public.requests where status in ('completed', 'cancelled', 'expired')
      );
  return removed;
end;
$$;

-- Admin list of flagged rides (participants' live position included for review).
create or replace function public.admin_flagged_rides()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select case
    when not is_admin() then '[]'::jsonb
    else coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
  end
  from (
    select r.*, (
      select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc), '[]'::jsonb)
        from public.ride_safety_events e where e.request_id = r.id
    ) as events
      from public.requests r
     where r.flagged
     order by r.created_at desc
     limit 50
  ) x;
$$;

-- ------------------------------------------------------------- 6. grants

revoke all on function public.route_distance_m(double precision, double precision, jsonb) from public;
grant execute on function public.route_distance_m(double precision, double precision, jsonb) to authenticated;

revoke all on function public.is_ride_participant(uuid) from public;
grant execute on function public.is_ride_participant(uuid) to authenticated;
revoke all on function public.is_ride_driver(uuid) from public;
grant execute on function public.is_ride_driver(uuid) to authenticated;
revoke all on function public.is_approved_driver(uuid) from public;
grant execute on function public.is_approved_driver(uuid) to authenticated;

revoke all on function public.start_ride(uuid, jsonb) from public;
grant execute on function public.start_ride(uuid, jsonb) to authenticated;

revoke all on function public.ride_publish_location(uuid, double precision, double precision, double precision, double precision, double precision) from public;
grant execute on function public.ride_publish_location(uuid, double precision, double precision, double precision, double precision, double precision) to authenticated;

revoke all on function public.ride_respond_safety(uuid, text, text) from public;
grant execute on function public.ride_respond_safety(uuid, text, text) to authenticated;

revoke all on function public.ride_escalate_safety(uuid) from public;
grant execute on function public.ride_escalate_safety(uuid) to authenticated;

revoke all on function public.ride_stop_sharing(uuid) from public;
grant execute on function public.ride_stop_sharing(uuid) to authenticated;

revoke all on function public.ride_update_route(uuid, jsonb) from public;
grant execute on function public.ride_update_route(uuid, jsonb) to authenticated;

revoke all on function public.complete_ride(uuid) from public;
grant execute on function public.complete_ride(uuid) to authenticated;

revoke all on function public.ride_live_state(uuid) from public;
grant execute on function public.ride_live_state(uuid) to authenticated;

revoke all on function public.purge_ride_trails() from public;
grant execute on function public.purge_ride_trails() to authenticated;

revoke all on function public.admin_flagged_rides() from public;
grant execute on function public.admin_flagged_rides() to authenticated;

-- ended_early / end_reason are set only by complete_ride() (security definer).
-- Block direct column updates by clients even if an update policy is added later.
revoke update (ended_early, end_reason) on public.requests from anon, authenticated;

commit;

-- Afterwards, run the 24 h purge on a schedule (Supabase → Database → Cron, or
-- pg_cron if enabled):
--   select cron.schedule('purge-ride-trails', '*/30 * * * *', $$select public.purge_ride_trails()$$);
