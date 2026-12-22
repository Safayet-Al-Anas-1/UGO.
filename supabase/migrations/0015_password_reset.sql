-- Forgot password without SMS and without email.
--
-- The student proves the account with two facts already stored on it: the
-- registered phone number, then the home address typed at sign-up. The new
-- password is hashed by bcrypt into auth.users.encrypted_password, which is the
-- same column Supabase Auth reads for signInWithPassword(), so Student ID login
-- works with the new password straight away.
--
-- The functions are SECURITY DEFINER because the anon role cannot touch
-- auth.users. They expose three answers only: does the number exist, does the
-- address match, and the reset result. No email, no hash and no other profile
-- row is returned.
--
-- Run with `npx supabase db push`, or paste into the dashboard SQL editor.

-- Does an account use this number?
create or replace function public.reset_account_exists(p_phone text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 10
      and right(regexp_replace(p.phone, '\D', '', 'g'), 10)
        = right(regexp_replace(p_phone, '\D', '', 'g'), 10)
  );
$$;

revoke all on function public.reset_account_exists(text) from public;
grant execute on function public.reset_account_exists(text) to anon, authenticated;

-- Does the typed address match the one on that account?
create or replace function public.reset_check_address(p_phone text, p_address text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where coalesce(btrim(p.address), '') <> ''
      and lower(btrim(p.address)) = lower(btrim(coalesce(p_address, '')))
      and length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 10
      and right(regexp_replace(p.phone, '\D', '', 'g'), 10)
        = right(regexp_replace(p_phone, '\D', '', 'g'), 10)
  );
$$;

revoke all on function public.reset_check_address(text, text) from public;
grant execute on function public.reset_check_address(text, text) to anon, authenticated;

-- Sets the new password. Returns one of:
--   ok            the password was changed
--   no_account    no profile uses that number
--   bad_address   the number exists but the address does not match
--   weak_password the password is shorter than 8 characters
create or replace function public.reset_password(p_phone text, p_address text, p_password text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if length(coalesce(p_password, '')) < 8 then
    return 'weak_password';
  end if;

  select p.id
    into v_id
  from public.profiles p
  where coalesce(btrim(p.address), '') <> ''
    and lower(btrim(p.address)) = lower(btrim(coalesce(p_address, '')))
    and length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 10
    and right(regexp_replace(p.phone, '\D', '', 'g'), 10)
      = right(regexp_replace(p_phone, '\D', '', 'g'), 10)
  order by p.created_at
  limit 1;

  if v_id is null then
    if public.reset_account_exists(p_phone) then
      return 'bad_address';
    end if;
    return 'no_account';
  end if;

  update auth.users u
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         updated_at = now()
   where u.id = v_id;

  update public.profiles p
     set password_set_at = now()
   where p.id = v_id;

  return 'ok';
end;
$$;

revoke all on function public.reset_password(text, text, text) from public;
grant execute on function public.reset_password(text, text, text) to anon, authenticated;
