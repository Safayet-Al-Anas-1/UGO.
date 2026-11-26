-- Student ID verification (front + back only) and query indexes.
--
-- Face/selfie verification was removed: the selfie column is dropped and the
-- review states become pending / approved / rejected (the old "verified" value
-- is migrated to "approved").

alter table verifications
  add column if not exists id_card_front_path text,
  add column if not exists id_card_back_path text,
  add column if not exists reviewed_by uuid references profiles(id);

-- Existing single-image rows become the front image; the back is unknown.
update verifications
  set id_card_front_path = coalesce(id_card_front_path, id_card_path)
  where id_card_front_path is null;

-- Map the old state before tightening the check constraint.
alter table verifications drop constraint if exists verifications_status_check;
update verifications set status = 'approved' where status = 'verified';
alter table verifications
  add constraint verifications_status_check
  check (status in ('pending', 'approved', 'rejected'));

alter table verifications
  alter column id_card_front_path set not null;

-- No selfie or single-card column is kept.
alter table verifications drop column if exists selfie_paths;
alter table verifications drop column if exists id_card_path;

-- One verification row per account.
create unique index if not exists verifications_user_id_key on verifications(user_id);

-- ---- Indexes for feeds, inbox and profile queries ----
create index if not exists posts_created_at_idx on posts(created_at desc);
create index if not exists posts_user_created_idx on posts(user_id, created_at desc);

create index if not exists moments_created_at_idx on moments(created_at desc);
create index if not exists moments_user_created_idx on moments(user_id, created_at desc);
create index if not exists moments_expires_at_idx on moments(expires_at);

create index if not exists messages_conversation_created_idx on messages(conversation_id, created_at desc);
create index if not exists messages_sender_idx on messages(sender_id);
create index if not exists conversation_members_user_idx on conversation_members(user_id);

create index if not exists notifications_user_created_idx on notifications(user_id, created_at desc);
create index if not exists notifications_unread_idx on notifications(user_id) where read = false;

create index if not exists post_likes_post_idx on post_likes(post_id);
create index if not exists post_comments_post_created_idx on post_comments(post_id, created_at);

create index if not exists follows_follower_idx on follows(follower_id);
create index if not exists follows_following_idx on follows(following_id);

create index if not exists profiles_email_idx on profiles(lower(email));
create index if not exists requests_created_at_idx on requests(created_at desc);
create index if not exists requests_status_idx on requests(status);
