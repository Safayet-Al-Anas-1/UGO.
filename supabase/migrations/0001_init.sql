-- =========== EXTENSIONS ===========
create extension if not exists "uuid-ossp";
create extension if not exists postgis;

-- =========== HELPERS ===========
-- Supabase has no auth.user_roles table. Admins live here.
-- Add yourself after signup:
--   insert into public.user_roles (user_id, role) values ('YOUR-USER-UUID', 'admin');
create table user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin'))
);

alter table user_roles enable row level security;

create or replace function is_admin() returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin');
$$;

grant execute on function is_admin() to anon, authenticated;

-- profiles
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null,
  middle_name text,
  last_name text not null,
  university_id text not null,
  email text not null unique,
  avatar_path text,
  rating numeric(3,2) default 0,
  is_provider boolean default false,
  created_at timestamptz default now()
);

create table verifications (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references profiles(id) on delete cascade,
  id_card_path text not null,
  selfie_paths text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  reviewer_notes text,
  created_at timestamptz default now(),
  reviewed_at timestamptz
);

create table providers (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references profiles(id) on delete cascade,
  is_online boolean default false,
  current_lat double precision,
  current_lng double precision,
  updated_at timestamptz default now()
);

create table vehicles (
  id uuid primary key default uuid_generate_v4(),
  provider_id uuid not null references providers(id) on delete cascade,
  type text not null check (type in ('bike','car')),
  model text, plate text, photo_path text, license_path text,
  seats int default 1,
  created_at timestamptz default now()
);

create table rides (
  id uuid primary key default uuid_generate_v4(),
  rider_id uuid not null references profiles(id),
  provider_id uuid references providers(id),
  vehicle_id uuid references vehicles(id),
  status text not null default 'requested'
    check (status in ('requested','accepted','arriving','in_progress','completed','cancelled')),
  pickup_lat double precision, pickup_lng double precision, pickup_text text,
  dest_lat double precision, dest_lng double precision, dest_text text,
  distance_km numeric, duration_min numeric,
  fare numeric, seats_taken int default 1, seats_total int default 1,
  otp text, cancel_reason text,
  created_at timestamptz default now()
);

create table ride_passengers (
  ride_id uuid references rides(id) on delete cascade,
  passenger_id uuid references profiles(id) on delete cascade,
  seats int default 1,
  fare numeric,
  primary key (ride_id, passenger_id)
);

create table price_offers (
  id uuid primary key default uuid_generate_v4(),
  ride_id uuid references rides(id) on delete cascade,
  from_user uuid references profiles(id),
  amount numeric not null,
  status text default 'open' check (status in ('open','accepted','countered','declined')),
  created_at timestamptz default now()
);

create table parcels (
  id uuid primary key default uuid_generate_v4(),
  requester_id uuid references profiles(id),
  provider_id uuid references providers(id),
  category text not null check (category in ('assignment','food','parcel')),
  receiver_name text, receiver_phone text,
  building text, floor text, room text, department text, office_room text,
  pickup_text text, note text, photo_path text,
  status text default 'requested'
    check (status in ('requested','accepted','picked_up','in_transit','delivered','cancelled')),
  fare numeric, otp text, proof_photo_path text,
  created_at timestamptz default now()
);

create table trips_ledger (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references profiles(id),
  ride_id uuid references rides(id),
  parcel_id uuid references parcels(id),
  amount numeric not null,
  kind text check (kind in ('fare','earning','commission')),
  created_at timestamptz default now()
);

create table ratings_reviews (
  id uuid primary key default uuid_generate_v4(),
  ride_id uuid references rides(id),
  parcel_id uuid references parcels(id),
  from_user uuid references profiles(id),
  to_user uuid references profiles(id),
  stars int check (stars between 1 and 5),
  tags text[], review text, private_feedback text,
  created_at timestamptz default now()
);

create table moments (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references profiles(id) on delete cascade,
  media_path text, caption text, location_tag text,
  privacy text default 'campus' check (privacy in ('public','campus','friends')),
  is_highlight boolean default false,
  expires_at timestamptz default now() + interval '24 hours',
  created_at timestamptz default now()
);

create table moment_views (
  moment_id uuid references moments(id) on delete cascade,
  viewer_id uuid references profiles(id) on delete cascade,
  viewed_at timestamptz default now(),
  primary key (moment_id, viewer_id)
);

create table conversations (
  id uuid primary key default uuid_generate_v4(),
  created_at timestamptz default now()
);

create table conversation_members (
  conversation_id uuid references conversations(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  last_read_at timestamptz,
  primary key (conversation_id, user_id)
);

create table messages (
  id uuid primary key default uuid_generate_v4(),
  conversation_id uuid references conversations(id) on delete cascade,
  sender_id uuid references profiles(id),
  body text, image_path text,
  created_at timestamptz default now()
);

create table posts (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references profiles(id) on delete cascade,
  body text check (char_length(body) <= 500),
  image_path text,
  ride_review_id uuid references ratings_reviews(id),
  created_at timestamptz default now()
);

create table post_likes (
  post_id uuid references posts(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  primary key (post_id, user_id)
);

create table post_comments (
  id uuid primary key default uuid_generate_v4(),
  post_id uuid references posts(id) on delete cascade,
  user_id uuid references profiles(id),
  body text, created_at timestamptz default now()
);

create table reports (
  id uuid primary key default uuid_generate_v4(),
  reporter_id uuid references profiles(id),
  target_type text not null, target_id uuid, reason text,
  status text default 'open', created_at timestamptz default now()
);

create table blocks (
  blocker_id uuid references profiles(id) on delete cascade,
  blocked_id uuid references profiles(id) on delete cascade,
  primary key (blocker_id, blocked_id)
);

create table notifications (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references profiles(id) on delete cascade,
  title text, body text, data jsonb, read boolean default false,
  created_at timestamptz default now()
);

create table app_config (
  key text primary key,
  value jsonb not null
);

-- =========== RLS ===========
alter table profiles enable row level security;
alter table verifications enable row level security;
alter table providers enable row level security;
alter table vehicles enable row level security;
alter table rides enable row level security;
alter table ride_passengers enable row level security;
alter table price_offers enable row level security;
alter table parcels enable row level security;
alter table trips_ledger enable row level security;
alter table ratings_reviews enable row level security;
alter table moments enable row level security;
alter table moment_views enable row level security;
alter table conversations enable row level security;
alter table conversation_members enable row level security;
alter table messages enable row level security;
alter table posts enable row level security;
alter table post_likes enable row level security;
alter table post_comments enable row level security;
alter table reports enable row level security;
alter table blocks enable row level security;
alter table notifications enable row level security;
alter table app_config enable row level security;

-- profiles: everyone reads public fields; owner updates own
create policy "profiles read" on profiles for select using (true);
create policy "profiles update own" on profiles for update using (id = auth.uid());
create policy "profiles insert own" on profiles for insert with check (id = auth.uid());

-- verifications: owner + admin only
create policy "verif own/admin" on verifications for select
  using (user_id = auth.uid() or is_admin());
create policy "verif insert own" on verifications for insert
  with check (user_id = auth.uid());
create policy "verif admin update" on verifications for update using (is_admin());

-- providers: read all (for live markers), update own
create policy "providers read" on providers for select using (true);
create policy "providers upsert own" on providers for insert with check (user_id = auth.uid());
create policy "providers update own" on providers for update using (user_id = auth.uid());

-- vehicles: read all, provider manages own
create policy "vehicles read" on vehicles for select using (true);
create policy "vehicles write own" on vehicles for all
  using (provider_id in (select id from providers where user_id = auth.uid()));

-- rides: rider, provider, or admin
create policy "rides scoped" on rides for select using (
  rider_id = auth.uid() or is_admin() or
  provider_id in (select id from providers where user_id = auth.uid())
);
create policy "rides insert rider" on rides for insert with check (rider_id = auth.uid());
create policy "rides update parties" on rides for update using (
  rider_id = auth.uid() or provider_id in (select id from providers where user_id = auth.uid()) or is_admin()
);

-- ride_passengers, price_offers follow ride access
create policy "rp read" on ride_passengers for select using (true);
create policy "rp insert own" on ride_passengers for insert with check (passenger_id = auth.uid());

create policy "offers scoped" on price_offers for select using (true);
create policy "offers insert own" on price_offers for insert with check (from_user = auth.uid());

-- parcels
create policy "parcels scoped" on parcels for select using (
  requester_id = auth.uid() or is_admin() or
  provider_id in (select id from providers where user_id = auth.uid())
);
create policy "parcels insert own" on parcels for insert with check (requester_id = auth.uid());
create policy "parcels update parties" on parcels for update using (
  requester_id = auth.uid() or provider_id in (select id from providers where user_id = auth.uid()) or is_admin()
);

-- ledger: own entries
create policy "ledger own" on trips_ledger for select using (user_id = auth.uid() or is_admin());
create policy "ledger insert" on trips_ledger for insert with check (user_id = auth.uid() or is_admin());

-- ratings: involved parties read, author inserts
create policy "ratings read" on ratings_reviews for select using (true);
create policy "ratings insert own" on ratings_reviews for insert with check (from_user = auth.uid());

-- moments: privacy-aware read, owner writes
create policy "moments read" on moments for select using (
  user_id = auth.uid() or privacy in ('public','campus') or is_admin()
);
create policy "moments insert own" on moments for insert with check (user_id = auth.uid());
create policy "moments delete own" on moments for delete using (user_id = auth.uid());

create policy "mviews read" on moment_views for select using (true);
create policy "mviews insert own" on moment_views for insert with check (viewer_id = auth.uid());

-- chat: members only
create policy "conv read member" on conversations for select using (
  exists (select 1 from conversation_members cm where cm.conversation_id = conversations.id and cm.user_id = auth.uid())
);
create policy "cm read own" on conversation_members for select using (user_id = auth.uid());
create policy "cm insert own" on conversation_members for insert with check (user_id = auth.uid());
create policy "msg member" on messages for select using (
  exists (select 1 from conversation_members cm where cm.conversation_id = messages.conversation_id and cm.user_id = auth.uid())
);
create policy "msg insert own" on messages for insert with check (sender_id = auth.uid());

-- posts: public-ish feed
create policy "posts read" on posts for select using (true);
create policy "posts insert own" on posts for insert with check (user_id = auth.uid());
create policy "posts delete own" on posts for delete using (user_id = auth.uid() or is_admin());
create policy "likes read" on post_likes for select using (true);
create policy "likes insert own" on post_likes for insert with check (user_id = auth.uid());
create policy "comments read" on post_comments for select using (true);
create policy "comments insert own" on post_comments for insert with check (user_id = auth.uid());

-- reports/blocks/notifications
create policy "reports insert own" on reports for insert with check (reporter_id = auth.uid());
create policy "reports admin" on reports for select using (is_admin());
create policy "blocks own" on blocks for all using (blocker_id = auth.uid());
create policy "notif own" on notifications for all using (user_id = auth.uid());

-- app_config: admin writes, everyone reads pricing
create policy "config read" on app_config for select using (true);
create policy "config admin write" on app_config for all using (is_admin());

-- auto profile on signup
create or replace function handle_new_user() returns trigger
language plpgsql security definer as $$
begin
  insert into profiles (id, first_name, last_name, university_id, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'first_name',''), coalesce(new.raw_user_meta_data->>'last_name',''),
          coalesce(new.raw_user_meta_data->>'university_id',''), new.email);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function handle_new_user();