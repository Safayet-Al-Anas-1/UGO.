-- Ugo! community backend: ride/parcel requests, moments, posts, notifications, chat.
-- Fan-out and first-accept-wins live HERE (server side), never in the client.

create extension if not exists pgcrypto;

-- ---------- REQUESTS ----------
create table if not exists public.requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  service text not null check (service in ('bike','car','parcel')),
  status text not null default 'open' check (status in ('open','taken','on_the_way','picked_up','completed','cancelled','expired')),
  pickup_lat double precision not null,
  pickup_lng double precision not null,
  pickup_label text not null,
  dest_lat double precision not null,
  dest_lng double precision not null,
  dest_label text not null,
  distance_km numeric not null,
  duration_min numeric not null,
  fare numeric not null,
  parcel jsonb,
  acceptor_id uuid references public.profiles(id),
  acceptor_lat double precision,
  acceptor_lng double precision,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  taken_at timestamptz,
  completed_at timestamptz
);
create index if not exists requests_status_idx on public.requests(status, created_at desc);

-- ---------- MOMENTS ----------
create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media text not null check (media in ('photo','video','text')),
  media_path text,
  text text,
  bg_color text,
  caption text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create table if not exists public.moment_views (
  moment_id uuid references public.moments(id) on delete cascade,
  viewer_id uuid references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (moment_id, viewer_id)
);

-- ---------- COMMUNITY ----------
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  text text not null,
  image_paths text[] not null default '{}',
  created_at timestamptz not null default now()
);
create table if not exists public.post_likes (
  post_id uuid references public.posts(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  primary key (post_id, user_id)
);
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references public.posts(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  text text not null,
  created_at timestamptz not null default now()
);

-- ---------- NOTIFICATIONS ----------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete cascade,
  category text not null,
  text text not null,
  target_type text not null,
  target_id uuid,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id, read, created_at desc);

create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  muted jsonb not null default '{}'
);

-- ---------- CHAT ----------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.requests(id) on delete set null,
  created_by uuid references public.profiles(id),
  is_group boolean not null default false,
  title text,
  created_at timestamptz not null default now()
);
create table if not exists public.conversation_members (
  conversation_id uuid references public.conversations(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  primary key (conversation_id, user_id)
);
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.conversations(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete cascade,
  text text,
  image_path text,
  read_by uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists messages_conv_idx on public.messages(conversation_id, created_at);

-- ---------- RLS ----------
alter table public.requests enable row level security;
alter table public.moments enable row level security;
alter table public.moment_views enable row level security;
alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.notifications enable row level security;
alter table public.user_settings enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

-- requests: auth read; insert own; no direct update (use accept_request / cancel RPCs)
drop policy if exists requests_read on public.requests;
create policy requests_read on public.requests for select to authenticated using (true);
drop policy if exists requests_insert on public.requests;
create policy requests_insert on public.requests for insert to authenticated with check (requester_id = auth.uid());

-- moments
drop policy if exists moments_read on public.moments;
create policy moments_read on public.moments for select to authenticated using (expires_at > now());
drop policy if exists moments_insert on public.moments;
create policy moments_insert on public.moments for insert to authenticated with check (user_id = auth.uid());
drop policy if exists moment_views_read on public.moment_views;
create policy moment_views_read on public.moment_views for select to authenticated using (true);
drop policy if exists moment_views_insert on public.moment_views;
create policy moment_views_insert on public.moment_views for insert to authenticated with check (viewer_id = auth.uid());

-- posts
drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select to authenticated using (true);
drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts for insert to authenticated with check (user_id = auth.uid());
drop policy if exists posts_modify on public.posts;
create policy posts_modify on public.posts for update to authenticated using (user_id = auth.uid());
drop policy if exists posts_delete on public.posts;
create policy posts_delete on public.posts for delete to authenticated using (user_id = auth.uid());
drop policy if exists likes_all on public.post_likes;
create policy likes_all on public.post_likes for all to authenticated using (true) with check (user_id = auth.uid());
drop policy if exists comments_read on public.post_comments;
create policy comments_read on public.post_comments for select to authenticated using (true);
drop policy if exists comments_insert on public.post_comments;
create policy comments_insert on public.post_comments for insert to authenticated with check (user_id = auth.uid());

-- notifications: only recipient reads/updates
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid());

-- settings own
drop policy if exists settings_all on public.user_settings;
create policy settings_all on public.user_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- chat: members only
drop policy if exists conversations_read on public.conversations;
create policy conversations_read on public.conversations for select to authenticated
  using (exists (select 1 from public.conversation_members m where m.conversation_id = id and m.user_id = auth.uid()));
drop policy if exists members_read on public.conversation_members;
create policy members_read on public.conversation_members for select to authenticated using (true);
drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated
  using (exists (select 1 from public.conversation_members m where m.conversation_id = messages.conversation_id and m.user_id = auth.uid()));
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and exists (select 1 from public.conversation_members m where m.conversation_id = messages.conversation_id and m.user_id = auth.uid()));
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update to authenticated
  using (exists (select 1 from public.conversation_members m where m.conversation_id = messages.conversation_id and m.user_id = auth.uid()));

-- ---------- BACKEND FAN-OUT ----------
create or replace function public.fan_out()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  actor uuid;
  cat text;
  label text;
  target text;
  actor_name text;
begin
  if TG_TABLE_NAME = 'requests' then
    actor := new.requester_id;
    cat := case when new.service = 'parcel' then 'parcel' else 'ride' end;
    target := 'request';
    label := actor_name || ' requested ' || case when new.service='parcel' then 'a parcel' else 'a '||new.service||' ride' end || ' · ' || new.pickup_label || ' → ' || new.dest_label;
  elsif TG_TABLE_NAME = 'moments' then
    actor := new.user_id; cat := 'moment'; target := 'moment';
    label := actor_name || ' shared a moment';
  else
    actor := new.user_id; cat := 'post'; target := 'post';
    label := actor_name || ' published a post';
  end if;

  select coalesce(first_name || ' ' || last_name, 'A member') into actor_name from public.profiles where id = actor;
  -- rebuild label now that actor_name is known
  if TG_TABLE_NAME = 'requests' then
    label := actor_name || ' requested ' || case when new.service='parcel' then 'a parcel' else 'a '||new.service||' ride' end || ' · ' || new.pickup_label || ' → ' || new.dest_label;
  elsif TG_TABLE_NAME = 'moments' then
    label := actor_name || ' shared a moment';
  else
    label := actor_name || ' published a post';
  end if;

  insert into public.notifications (user_id, actor_id, category, text, target_type, target_id)
  select p.id, actor, cat, label, target, new.id
  from public.profiles p
  where p.id <> actor
    and not coalesce((select (s.muted ->> cat)::boolean from public.user_settings s where s.user_id = p.id), false);

  -- Push (FCM) is delivered by an edge function subscribed to notifications inserts.
  return new;
end;
$$;

drop trigger if exists requests_fan_out on public.requests;
create trigger requests_fan_out after insert on public.requests for each row execute function public.fan_out();
drop trigger if exists moments_fan_out on public.moments;
create trigger moments_fan_out after insert on public.moments for each row execute function public.fan_out();
drop trigger if exists posts_fan_out on public.posts;
create trigger posts_fan_out after insert on public.posts for each row execute function public.fan_out();

-- ---------- FIRST ACCEPT WINS (atomic) ----------
create or replace function public.accept_request(p_request_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  req public.requests%rowtype;
  conv uuid;
  acceptor_name text;
begin
  -- Atomic compare-and-set: only one caller can flip open -> taken.
  update public.requests
     set status = 'taken', acceptor_id = auth.uid(), taken_at = now()
   where id = p_request_id and status = 'open' and requester_id <> auth.uid()
  returning * into req;

  if not found then
    return json_build_object('ok', false, 'reason', 'taken');
  end if;

  select coalesce(first_name || ' ' || last_name, 'A member') into acceptor_name from public.profiles where id = auth.uid();

  -- 1:1 conversation between requester and acceptor
  insert into public.conversations (request_id, created_by) values (req.id, auth.uid()) returning id into conv;
  insert into public.conversation_members (conversation_id, user_id) values (conv, req.requester_id), (conv, auth.uid());
  insert into public.messages (conversation_id, sender_id, text, read_by)
    values (conv, auth.uid(), 'Hi! I accepted your request. On my way 🚗', array[auth.uid()]);

  -- Notify only the requester (others update via realtime, no push).
  insert into public.notifications (user_id, actor_id, category, text, target_type, target_id)
    values (req.requester_id, auth.uid(), 'request_taken', acceptor_name || ' accepted your request', 'request', req.id);

  return json_build_object('ok', true, 'request_id', req.id, 'conversation_id', conv);
end;
$$;

-- ---------- EXPIRY (schedule with pg_cron every minute) ----------
create or replace function public.expire_open_requests()
returns void language sql security definer set search_path = public as $$
  update public.requests set status = 'expired' where status = 'open' and expires_at < now();
  delete from public.moments where expires_at < now();
$$;
-- select cron.schedule('ugo-expire', '* * * * *', 'select public.expire_open_requests()');

-- Realtime publication (client subscribes to requests/notifications/messages).
alter publication supabase_realtime add table public.requests;
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.moments;
alter publication supabase_realtime add table public.posts;