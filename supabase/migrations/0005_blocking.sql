-- Blocking: a user can block another user; either side blocking stops chat.
-- The table itself already exists in 0001_init.sql.

alter table public.blocks add column if not exists created_at timestamptz not null default now();

alter table public.blocks enable row level security;

drop policy if exists "blocks_read_own" on public.blocks;
create policy "blocks_read_own"
  on public.blocks for select
  using (auth.uid() = blocker_id or auth.uid() = blocked_id);

drop policy if exists "blocks_insert_own" on public.blocks;
create policy "blocks_insert_own"
  on public.blocks for insert
  with check (auth.uid() = blocker_id);

drop policy if exists "blocks_delete_own" on public.blocks;
create policy "blocks_delete_own"
  on public.blocks for delete
  using (auth.uid() = blocker_id);
