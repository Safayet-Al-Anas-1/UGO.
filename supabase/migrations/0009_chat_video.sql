-- Chat video messages: keep a small thumbnail beside the file so a conversation
-- only loads 20 message rows and a few ~20 KB JPEGs, never the videos themselves.

alter table messages add column if not exists video_thumb_path text;

-- "Load 20 earlier messages" walks backwards through one conversation.
create index if not exists messages_conversation_created_idx
  on messages (conversation_id, created_at desc);
