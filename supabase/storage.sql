-- Run once in the Supabase SQL editor after 0001_init.sql.
-- Creates the three buckets the app uploads into, plus owner-only policies.
-- Upload paths look like: <auth user uuid>/<filename>.jpg

insert into storage.buckets (id, name, public)
values
  ('avatars', 'avatars', true),
  ('id-cards', 'id-cards', false),
  ('selfies', 'selfies', false)
on conflict (id) do update set public = excluded.public;

create policy "avatars public read"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "avatars insert own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "id-cards insert own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'id-cards'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "id-cards select own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'id-cards'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

create policy "selfies insert own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'selfies'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "selfies select own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'selfies'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );
