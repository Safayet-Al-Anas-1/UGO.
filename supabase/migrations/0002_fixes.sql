-- Incremental fixes for projects that already ran 0001_init.sql + storage.sql.
-- Safe to run once on a fresh database too.

-- Chat creation was blocked: conversations had RLS enabled but no INSERT policy.
alter table conversations
  add column if not exists created_by uuid references profiles(id) default auth.uid();

drop policy if exists "conv insert authenticated" on conversations;
create policy "conv insert authenticated" on conversations
  for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "cm insert own" on conversation_members;
create policy "cm insert own" on conversation_members
  for insert to authenticated
  with check (
    user_id = auth.uid()
    or exists (
      select 1 from conversations c
      where c.id = conversation_id and c.created_by = auth.uid()
    )
  );

-- Message INSERT previously checked sender only, not membership.
drop policy if exists "msg insert own" on messages;
create policy "msg insert own" on messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from conversation_members cm
      where cm.conversation_id = messages.conversation_id
        and cm.user_id = auth.uid()
    )
  );

-- Owner-managed updates/deletes that the client needs.
drop policy if exists "moments update own" on moments;
create policy "moments update own" on moments
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "posts update own" on posts;
create policy "posts update own" on posts
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "profiles delete own" on profiles;
create policy "profiles delete own" on profiles
  for delete using (id = auth.uid());

drop policy if exists "reports read own" on reports;
create policy "reports read own" on reports
  for select using (reporter_id = auth.uid() or is_admin());

-- Storage: allow owners to replace/remove their own objects.
drop policy if exists "avatars update own" on storage.objects;
create policy "avatars update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars delete own" on storage.objects;
create policy "avatars delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "id-cards update own" on storage.objects;
create policy "id-cards update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'id-cards' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'id-cards' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "id-cards delete own" on storage.objects;
create policy "id-cards delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'id-cards' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "selfies update own" on storage.objects;
create policy "selfies update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'selfies' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'selfies' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "selfies delete own" on storage.objects;
create policy "selfies delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'selfies' and (storage.foldername(name))[1] = auth.uid()::text);

-- Pin search_path on the signup trigger helper.
create or replace function handle_new_user() returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into profiles (id, first_name, last_name, university_id, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    coalesce(new.raw_user_meta_data->>'university_id', ''),
    new.email
  );
  return new;
end $$;