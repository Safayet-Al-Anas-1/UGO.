-- New email-first onboarding (six steps).
--
-- This migration only touches the database shape the new flow needs:
--   1. the home-address column and its helpers are gone
--   2. people search and the signup trigger stop reading the address
--   3. the private `student-ids` bucket accepts the two card photos
--
-- The six screens themselves live in the app. Account progress is kept in
-- auth.users.raw_user_meta_data (`onboarding_step`, `onboarding_completed`), so
-- no profile columns are added for it.
--
-- Run with `npx supabase db push`, or paste into the dashboard SQL editor.

-- ---------------------------------------------------------------------------
-- 1. Remove the address
-- ---------------------------------------------------------------------------

-- These SQL bodies read profiles.address, so they must go before the column.
drop function if exists public.search_people(text, int);
drop function if exists public.reset_password(text, text, text);
drop function if exists public.reset_check_address(text, text);
drop function if exists public.reset_account_exists(text);

drop index if exists public.profiles_address_trgm;
alter table public.profiles drop column if exists address;

-- ---------------------------------------------------------------------------
-- 2. People search without the address
-- ---------------------------------------------------------------------------

create or replace function public.search_people(q text, max_rows int default 20)
returns setof public.profiles
language sql
stable
security invoker
set search_path = public
as $$
  select *
  from public.profiles
  where btrim(q) <> ''
    and (
      first_name ilike '%' || q || '%'
      or middle_name ilike '%' || q || '%'
      or last_name ilike '%' || q || '%'
      or university_id ilike '%' || q || '%'
      or phone ilike '%' || q || '%'
      or email ilike '%' || q || '%'
    )
  order by
    case when university_id = q or phone = q then 0 else 1 end,
    first_name asc,
    last_name asc
  limit greatest(1, least(coalesce(max_rows, 20), 50));
$$;

grant execute on function public.search_people(text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Signup trigger: blank profile, no address
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, first_name, last_name, university_id, email, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    coalesce(new.raw_user_meta_data->>'university_id', ''),
    new.email,
    coalesce(new.raw_user_meta_data->>'phone', '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Private bucket for the two student-ID photos
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('student-ids', 'student-ids', false)
on conflict (id) do update set public = excluded.public;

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
