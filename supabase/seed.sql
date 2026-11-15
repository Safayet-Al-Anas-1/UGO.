-- Run after `supabase db reset` or manually. Uses placeholder auth user ids;
-- for a true seed, create users via the Supabase dashboard or a script that
-- calls auth.users directly. Simplified demo rows below.
insert into app_config (key, value) values
  ('pricing', '{"baseFare":50,"perKm":25,"perMin":2,"minFare":60,"bikeFactor":0.85,"fullCarSeats":4,"commissionRate":0,"roundTo":5}')
on conflict (key) do update set value = excluded.value;