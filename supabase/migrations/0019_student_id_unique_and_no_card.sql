-- Student ID is now the account key (collected at sign-up, no ID card photo).
-- Keep the columns nullable so older rows and admin review keep working, but
-- stop requiring them. Enforce uniqueness on the student ID number.

alter table public.profiles
  add column if not exists university_id text;

-- Allow multiple empty values (accounts created before the field existed) while
-- still rejecting a duplicate non-empty student ID.
create unique index if not exists profiles_university_id_unique
  on public.profiles (university_id)
  where university_id is not null and btrim(university_id) <> '';

-- ID card photos are no longer collected, so the verification row no longer
-- requires them. Keep the columns for any historical rows / admin review.
alter table public.verifications
  alter column id_card_front_path drop not null,
  alter column id_card_back_path drop not null;
