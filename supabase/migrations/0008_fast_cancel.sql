-- Fast, single-round-trip ride cancellation + ride query indexes.
--
-- The app currently talks to lib/demoBackend (see lib/backend.ts:7), so this
-- migration only takes effect once the client is pointed at Supabase. It is
-- additive and safe to run on an existing project.

-- ---------- INDEXES ----------
-- Requests are listed newest-first, filtered by status and by either party.
create index if not exists requests_requester_created_idx
  on public.requests(requester_id, created_at desc);
create index if not exists requests_acceptor_created_idx
  on public.requests(acceptor_id, created_at desc);
create index if not exists requests_created_idx
  on public.requests(created_at desc);
-- requests_status_idx (status, created_at desc) already exists in 0003.

-- Legacy rides table keeps the same access patterns.
create index if not exists rides_rider_created_idx
  on public.rides(rider_id, created_at desc);
create index if not exists rides_provider_created_idx
  on public.rides(provider_id, created_at desc);
create index if not exists rides_status_created_idx
  on public.rides(status, created_at desc);

-- ---------- POLICIES: (select auth.uid()) instead of a per-row call ----------
-- Wrapping auth.uid() in a scalar subquery lets Postgres evaluate it once per
-- statement (initPlan) rather than once per candidate row.
drop policy if exists "rides scoped" on public.rides;
create policy "rides scoped" on public.rides for select using (
  rider_id = (select auth.uid()) or is_admin() or
  provider_id in (select id from public.providers where user_id = (select auth.uid()))
);
drop policy if exists "rides insert rider" on public.rides;
create policy "rides insert rider" on public.rides for insert
  with check (rider_id = (select auth.uid()));
drop policy if exists "rides update parties" on public.rides;
create policy "rides update parties" on public.rides for update using (
  rider_id = (select auth.uid()) or
  provider_id in (select id from public.providers where user_id = (select auth.uid())) or
  is_admin()
);

drop policy if exists "parcels scoped" on public.parcels;
create policy "parcels scoped" on public.parcels for select using (
  requester_id = (select auth.uid()) or is_admin() or
  provider_id in (select id from public.providers where user_id = (select auth.uid()))
);
drop policy if exists "parcels update parties" on public.parcels;
create policy "parcels update parties" on public.parcels for update using (
  requester_id = (select auth.uid()) or
  provider_id in (select id from public.providers where user_id = (select auth.uid())) or
  is_admin()
);

-- ---------- ONE-CALL CANCEL ----------
-- Verifies the caller is a party to the ride, that the ride is still
-- cancellable, flips the status, and writes the notification in the same
-- transaction. Idempotent: cancelling an already cancelled ride succeeds.
create or replace function public.cancel_request(p_request_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.requests%rowtype;
  me uuid := auth.uid();
  cat text;
  rebroadcast boolean := false;
begin
  if me is null then
    return json_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  -- Row lock: a cancel racing an accept resolves deterministically.
  select * into req from public.requests where id = p_request_id for update;
  if not found then
    return json_build_object('ok', false, 'reason', 'missing');
  end if;

  if req.requester_id <> me and req.acceptor_id <> me then
    return json_build_object('ok', false, 'reason', 'forbidden');
  end if;

  -- Idempotent: already cancelled is a success, not an error.
  if req.status = 'cancelled' then
    return json_build_object('ok', true, 'rebroadcast', false);
  end if;

  cat := case when req.service = 'parcel' then 'parcel' else 'ride' end;

  -- Driver steps away before pickup: the request goes back to the open feed.
  if req.acceptor_id = me and req.status in ('taken', 'on_the_way') then
    update public.requests
       set status = 'open', acceptor_id = null, acceptor_lat = null,
           acceptor_lng = null, taken_at = null,
           expires_at = now() + interval '10 minutes'
     where id = req.id;
    rebroadcast := true;

    insert into public.notifications (user_id, actor_id, category, text, target_type, target_id)
    values (req.requester_id, me, cat,
            'Your request is available again · ' || req.pickup_label || ' → ' || req.dest_label,
            'request', req.id);

    return json_build_object('ok', true, 'rebroadcast', true);
  end if;

  -- Only open/taken/on_the_way are cancellable; a completed or expired ride is not.
  if req.status not in ('open', 'taken', 'on_the_way') then
    return json_build_object('ok', false, 'reason', 'not_cancellable');
  end if;

  update public.requests set status = 'cancelled' where id = req.id;

  insert into public.notifications (user_id, actor_id, category, text, target_type, target_id)
  values (
    case when me = req.requester_id then req.acceptor_id else req.requester_id end,
    me, cat, 'Request cancelled · ' || req.pickup_label || ' → ' || req.dest_label,
    'request', req.id
  );

  return json_build_object('ok', true, 'rebroadcast', false);
end;
$$;

revoke all on function public.cancel_request(uuid) from public;
grant execute on function public.cancel_request(uuid) to authenticated;
