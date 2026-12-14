-- App PIN: each of you sets your own 4-digit PIN, asked when the app opens or after a few minutes away.
--
-- Only a hash is stored: scrypt with a random salt per PIN and a server-side pepper, made on the mumaa
-- server, so even a copy of this table can't be turned back into PINs. Wrong guesses are counted here
-- so the wait after 5 wrong tries holds across devices.
--
-- Same lock-down as everything else: RLS on with no policies, reached only through the pin_*()
-- functions with the server-only read token, after the server has checked the Google sign-in.

create table if not exists public.app_pins (
  email text primary key,
  pin_hash text not null,
  failed integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.app_pins enable row level security;
revoke all on public.app_pins from anon, authenticated;

create or replace function public.pin_get(p_token text, p_email text)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public
as $$
declare
  p public.app_pins;
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  select * into p from public.app_pins where email = lower(trim(p_email));
  if not found then return null; end if;
  return jsonb_build_object('hash', p.pin_hash, 'failed', p.failed, 'lockedUntil', p.locked_until);
end;
$$;

create or replace function public.pin_set(p_token text, p_email text, p_hash text)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  insert into public.app_pins (email, pin_hash, failed, locked_until, updated_at)
  values (lower(trim(p_email)), p_hash, 0, null, now())
  on conflict (email) do update set pin_hash = excluded.pin_hash, failed = 0, locked_until = null, updated_at = now();
  return true;
end;
$$;

-- Record a try. A right PIN clears the count. Every 5th wrong one starts a wait: 5 minutes, then 10,
-- 20, … up to a day.
create or replace function public.pin_attempt(p_token text, p_email text, p_ok boolean)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  p public.app_pins;
  rounds integer;
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  if p_ok then
    update public.app_pins set failed = 0, locked_until = null, updated_at = now()
    where email = lower(trim(p_email)) returning * into p;
  else
    update public.app_pins set failed = failed + 1, updated_at = now()
    where email = lower(trim(p_email)) returning * into p;
    if found and p.failed % 5 = 0 then
      rounds := p.failed / 5;
      update public.app_pins
      set locked_until = now() + least(interval '1 day', interval '5 minutes' * power(2, rounds - 1))
      where email = p.email returning * into p;
    end if;
  end if;
  if p.email is null then return null; end if;
  return jsonb_build_object('failed', p.failed, 'lockedUntil', p.locked_until);
end;
$$;

revoke all on function public.pin_get(text, text) from public;
revoke all on function public.pin_set(text, text, text) from public;
revoke all on function public.pin_attempt(text, text, boolean) from public;
grant execute on function public.pin_get(text, text) to anon, authenticated;
grant execute on function public.pin_set(text, text, text) to anon, authenticated;
grant execute on function public.pin_attempt(text, text, boolean) to anon, authenticated;
