-- Public APK / release metadata bucket.
--
-- Run once in the Supabase SQL editor after supabase/storage.sql, then deploy
-- the Android build:
--
--   downloads/ulab-go-latest.apk   the APK (public read, service_role write only)
--   downloads/release.json         version metadata read by the update checker
--
-- Security model:
--   * public = true  → the object URL works without a session, which is what a
--                      student needs before they have an account.
--   * ONLY a SELECT policy exists. There is no insert/update/delete policy, so
--     anon and authenticated clients cannot upload, overwrite or delete
--     anything in this bucket. Only the service_role key (server side, never in
--     the app) bypasses RLS, so uploads happen from the dashboard or the
--     Supabase CLI with a logged-in token.
--   * Every other bucket keeps its own policies. id-cards stays private.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'downloads',
  'downloads',
  true,
  524288000, -- 500 MB ceiling; the platform's global limit applies on top
  array[
    'application/vnd.android.package-archive',
    'application/octet-stream',
    'application/json'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public read (also lets the app/tools list the bucket).
drop policy if exists "downloads public read" on storage.objects;
create policy "downloads public read"
  on storage.objects for select
  using (bucket_id = 'downloads');

-- Intentionally no insert / update / delete policies for `downloads`.
-- Do not add one that references auth.uid(): a student must never be able to
-- replace the APK that everyone else downloads.
