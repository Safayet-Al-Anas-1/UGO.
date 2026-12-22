-- Run once in the Supabase SQL editor after the migrations.
-- Buckets and their policies. Upload paths look like: <auth user uuid>/<file>.<ext>
--
-- Privacy:
--   avatars, posts, moments → public read (feed/profile media)
--   id-cards                → PRIVATE. Only the owner and admins can read.
--                             Never shown on profiles or in feeds, and the app
--                             deletes the objects after approval / 30 days.
--   student-ids             → PRIVATE. The new onboarding uploads front.jpg and
--                             back.jpg here; same owner/admin rules as id-cards.
-- The `selfies` bucket from the removed face step is dropped.

insert into storage.buckets (id, name, public)
values
  ('avatars', 'avatars', true),
  ('posts', 'posts', true),
  ('moments', 'moments', true),
  ('id-cards', 'id-cards', false),
  ('student-ids', 'student-ids', false),
  ('chat', 'chat', true)
on conflict (id) do update set public = excluded.public;

-- Face verification is gone; remove its bucket if an earlier install created it.
delete from storage.objects where bucket_id = 'selfies';
delete from storage.buckets where id = 'selfies';

create policy "avatars public read"
  on storage.objects for select
  using (bucket_id in ('avatars', 'posts', 'moments', 'chat'));

create policy "avatars insert own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "posts insert own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'posts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "moments insert own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'moments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Chat videos and their thumbnails live under <auth uid>/<conversation id>/.
create policy "chat insert own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "id-cards insert own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'id-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "id-cards select own or admin"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'id-cards'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

create policy "id-cards delete own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'id-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- The new onboarding flow's private student-ID photos.
drop policy if exists "student-ids insert own" on storage.objects;
create policy "student-ids insert own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'student-ids'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "student-ids update own" on storage.objects;
create policy "student-ids update own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'student-ids'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'student-ids'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "student-ids select own or admin" on storage.objects;
create policy "student-ids select own or admin"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'student-ids'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "student-ids delete own" on storage.objects;
create policy "student-ids delete own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'student-ids'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
