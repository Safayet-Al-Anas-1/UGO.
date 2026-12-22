-- Social graph: who follows whom, plus the indexes the profile screen needs.
--
-- No earlier migration created this table, so 0007_id_review_and_indexes.sql
-- failed at its first follows index ("relation follows does not exist") and the
-- rest of that file never ran. The table now lives here, beside its indexes and
-- policies, and 0007 no longer mentions it.
--
-- App side: lib/demoBackend.ts followUser / unfollowUser / listFollows,
-- stores/dataStore.ts (follows, isFollowing, followerCount) and the follow
-- button + follower count in features/profile/ProfileView.tsx.

create extension if not exists pgcrypto;

create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint follows_follower_following_key unique (follower_id, following_id)
);

create index if not exists follows_follower_idx on public.follows (follower_id);
create index if not exists follows_following_idx on public.follows (following_id);

alter table public.follows enable row level security;

-- Any signed-in member can read the graph (follower counts, the follow button's
-- current state). A row can only be inserted or removed by the account it
-- belongs to, so nobody can follow or unfollow on someone else's behalf.
drop policy if exists "follows read" on public.follows;
create policy "follows read" on public.follows
  for select to authenticated using (true);

drop policy if exists "follows insert own" on public.follows;
create policy "follows insert own" on public.follows
  for insert to authenticated with check (follower_id = (select auth.uid()));

drop policy if exists "follows delete own" on public.follows;
create policy "follows delete own" on public.follows
  for delete to authenticated using (follower_id = (select auth.uid()));

-- PostgREST reaches the table as `authenticated`; guests get nothing.
revoke all on public.follows from anon;
grant select, insert, delete on public.follows to authenticated;
