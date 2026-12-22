-- Storage buckets and policies for every bucket the app uses.
--
-- Why this file exists: the dashboard Storage page was empty on this project,
-- so every upload failed ("Upload failed"), including the student-ID step.
-- This migration creates the buckets and their access rules. It does not change
-- any table, screen or onboarding step.
--
-- Buckets (name = what the code calls it):
--   student-ids  PRIVATE  ID card photos   <uid>/front.jpg, <uid>/back.jpg
--   id-cards     PRIVATE  legacy ID card photos (still in the upload union)
--   avatars      PUBLIC   profile pictures <uid>/avatar-*.jpg
--   posts        PUBLIC   feed photos and videos       <uid>/...
--   moments      PRIVATE  read by signed-in users only <uid>/...
--   chat          PRIVATE only chat participants        <uid>/<conversation>/...
--   downloads    PUBLIC   APK + release.json, read only (service_role writes)
--
-- Supabase allows ONE file_size_limit per bucket, not one per mime type, so
-- each media bucket gets the limit of its largest allowed type:
--   posts        100 MB (videos); images are kept near 10 MB by the app
--   moments       50 MB (videos); images are kept near 10 MB by the app
--   chat          25 MB (matches CHAT_VIDEO_MAX_BYTES in lib/chatVideo.ts)
--
-- Run with `npx supabase db push`, or paste into the dashboard SQL editor.

-- ---------------------------------------------------------------------------
-- 1. Buckets
-- ---------------------------------------------------------------------------
-- `public` is rewritten on every run so private buckets can never stay public.
-- The ID card bucket no longer takes JPEG only at any size: 10 MB, real types.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'student-ids', 'student-ids', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'id-cards', 'id-cards', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'avatars', 'avatars', true, 5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
  ),
  (
    'posts', 'posts', true, 104857600,
    array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
      'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/3gpp'
    ]
  ),
  (
    'moments', 'moments', false, 52428800,
    array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
      'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/3gpp'
    ]
  ),
  (
    'chat', 'chat', false, 26214400,
    array[
      'image/jpeg', 'image/png', 'image/webp',
      'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/3gpp'
    ]
  ),
  (
    'downloads', 'downloads', true, 524288000,
    array['application/vnd.android.package-archive', 'application/octet-stream', 'application/json']
  )
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- 2. Remove policies created by earlier ad-hoc SQL so each rule exists once
-- ---------------------------------------------------------------------------

drop policy if exists "avatars public read" on storage.objects;
drop policy if exists "avatars insert own" on storage.objects;
drop policy if exists "posts insert own" on storage.objects;
drop policy if exists "moments insert own" on storage.objects;
drop policy if exists "chat insert own" on storage.objects;
drop policy if exists "id-cards insert own" on storage.objects;
drop policy if exists "id-cards select own or admin" on storage.objects;
drop policy if exists "id-cards delete own" on storage.objects;
drop policy if exists "student-ids insert own" on storage.objects;
drop policy if exists "student-ids update own" on storage.objects;
drop policy if exists "student-ids select own or admin" on storage.objects;
drop policy if exists "student-ids delete own" on storage.objects;

-- ---------------------------------------------------------------------------
-- 3. Public buckets: anyone reads, the owner alone writes its own folder
-- ---------------------------------------------------------------------------

drop policy if exists "avatars read" on storage.objects;
create policy "avatars read"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "avatars write own" on storage.objects;
create policy "avatars write own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars update own" on storage.objects;
create policy "avatars update own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars delete own" on storage.objects;
create policy "avatars delete own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "posts read" on storage.objects;
create policy "posts read"
  on storage.objects for select
  using (bucket_id = 'posts');

drop policy if exists "posts write own" on storage.objects;
create policy "posts write own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'posts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "posts update own" on storage.objects;
create policy "posts update own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'posts'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'posts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "posts delete own" on storage.objects;
create policy "posts delete own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'posts'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 4. moments: private bucket, every signed-in user may read
--    (the app stores a signed URL, so an anonymous visitor cannot open it)
-- ---------------------------------------------------------------------------

drop policy if exists "moments read signed in" on storage.objects;
create policy "moments read signed in"
  on storage.objects for select to authenticated
  using (bucket_id = 'moments');

drop policy if exists "moments write own" on storage.objects;
create policy "moments write own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'moments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "moments update own" on storage.objects;
create policy "moments update own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'moments'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'moments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "moments delete own" on storage.objects;
create policy "moments delete own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'moments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 5. student-ids / id-cards: owner and admin only
--    Path: <uid>/front.jpg | <uid>/back.jpg
-- ---------------------------------------------------------------------------

drop policy if exists "student-ids write own" on storage.objects;
create policy "student-ids write own"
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

drop policy if exists "student-ids read own or admin" on storage.objects;
create policy "student-ids read own or admin"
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

drop policy if exists "id-cards write own" on storage.objects;
create policy "id-cards write own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'id-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "id-cards update own" on storage.objects;
create policy "id-cards update own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'id-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'id-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "id-cards read own or admin" on storage.objects;
create policy "id-cards read own or admin"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'id-cards'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "id-cards delete own" on storage.objects;
create policy "id-cards delete own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'id-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 6. chat: private. Only the members of that conversation can read or write.
--    Path: <uid>/<conversation_id>/<file>
--    A user still may only write inside their own folder.
-- ---------------------------------------------------------------------------

drop policy if exists "chat read participants" on storage.objects;
create policy "chat read participants"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat'
    and exists (
      select 1
      from public.conversation_members cm
      where cm.user_id = auth.uid()
        and cm.conversation_id::text = (storage.foldername(name))[2]
    )
  );

drop policy if exists "chat write participant own" on storage.objects;
create policy "chat write participant own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1
      from public.conversation_members cm
      where cm.user_id = auth.uid()
        and cm.conversation_id::text = (storage.foldername(name))[2]
    )
  );

drop policy if exists "chat update participant own" on storage.objects;
create policy "chat update participant own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'chat'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1
      from public.conversation_members cm
      where cm.user_id = auth.uid()
        and cm.conversation_id::text = (storage.foldername(name))[2]
    )
  )
  with check (
    bucket_id = 'chat'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1
      from public.conversation_members cm
      where cm.user_id = auth.uid()
        and cm.conversation_id::text = (storage.foldername(name))[2]
    )
  );

drop policy if exists "chat delete participant own" on storage.objects;
create policy "chat delete participant own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'chat'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1
      from public.conversation_members cm
      where cm.user_id = auth.uid()
        and cm.conversation_id::text = (storage.foldername(name))[2]
    )
  );

-- ---------------------------------------------------------------------------
-- 7. downloads: public read, no client writes (uploads use the service key)
-- ---------------------------------------------------------------------------

drop policy if exists "downloads public read" on storage.objects;
create policy "downloads public read"
  on storage.objects for select
  using (bucket_id = 'downloads');

-- ---------------------------------------------------------------------------
-- 8. Delete moments after 24 hours, files and rows
-- ---------------------------------------------------------------------------
-- 0018 deletes the object rows too, not only public.moments. Deleting a
-- storage.objects row removes the object from the bucket listing and makes its
-- URL fail. For the stored bytes themselves, keep an S3 lifecycle rule or run
-- the same delete through the Storage API with the service key.

create or replace function public.cleanup_expired_moments()
returns void
language plpgsql
security definer
set search_path = public, storage
as $$
begin
  delete from public.moment_views
  where moment_id in (
    select id from public.moments where expires_at < now()
  );

  delete from public.moments
  where expires_at < now();

  delete from storage.objects
  where bucket_id = 'moments'
    and created_at < now() - interval '24 hours';
end $$;

revoke all on function public.cleanup_expired_moments() from public;
grant execute on function public.cleanup_expired_moments() to service_role;

-- pg_cron is available on Supabase. Skip the schedule when the extension is
-- not installed (for example a local database without it).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;

    if exists (select 1 from cron.job where jobname = 'ugo-cleanup-moments') then
      perform cron.unschedule('ugo-cleanup-moments');
    end if;

    perform cron.schedule(
      'ugo-cleanup-moments',
      '*/15 * * * *',
      'select public.cleanup_expired_moments()'
    );
  else
    raise notice 'pg_cron is not available: schedule public.cleanup_expired_moments() yourself.';
  end if;
end $$;
