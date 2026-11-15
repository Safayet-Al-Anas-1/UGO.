-- Ugo! global search: phone + address on profiles, indexed people search.
-- Run once after 0003_community.sql.

create extension if not exists pg_trgm;

alter table public.profiles add column if not exists phone text not null default '';
alter table public.profiles add column if not exists address text not null default '';

-- One account per phone number (blank values from pre-existing rows stay allowed).
create unique index if not exists profiles_phone_key on public.profiles (phone) where phone <> '';

-- Trigram indexes keep ILIKE '%term%' fast as the student directory grows.
create index if not exists profiles_first_name_trgm on public.profiles using gin (first_name gin_trgm_ops);
create index if not exists profiles_last_name_trgm on public.profiles using gin (last_name gin_trgm_ops);
create index if not exists profiles_email_trgm on public.profiles using gin (email gin_trgm_ops);
create index if not exists profiles_university_id_trgm on public.profiles using gin (university_id gin_trgm_ops);
create index if not exists profiles_phone_trgm on public.profiles using gin (phone gin_trgm_ops);
create index if not exists profiles_address_trgm on public.profiles using gin (address gin_trgm_ops);

-- One round trip for the search screen. Exact roll/phone matches sort first.
-- security invoker keeps the profiles RLS policy in charge.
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
      or address ilike '%' || q || '%'
    )
  order by
    case when university_id = q or phone = q then 0 else 1 end,
    first_name asc,
    last_name asc
  limit greatest(1, least(coalesce(max_rows, 20), 50));
$$;

grant execute on function public.search_people(text, int) to authenticated;

-- New signups carry phone/address through auth metadata (the onboarding form).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer as $$
begin
  insert into public.profiles (id, first_name, last_name, university_id, email, phone, address)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    coalesce(new.raw_user_meta_data->>'university_id', ''),
    new.email,
    coalesce(new.raw_user_meta_data->>'phone', ''),
    coalesce(new.raw_user_meta_data->>'address', '')
  );
  return new;
end $$;
