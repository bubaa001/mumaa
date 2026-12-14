-- Fingerprint / Face ID unlock for the app PIN screen, using passkeys (WebAuthn).
--
-- The fingerprint never leaves the phone. When it is turned on, the phone makes a key pair and keeps
-- the private half locked behind the fingerprint; mumaa stores only the public half below. To
-- unlock, the phone signs a one-time challenge after the finger is recognised, and the server
-- checks that signature. The PIN keeps working as the backup.
--
-- Same lock-down as everything else: RLS on with no policies, reached only through the passkey_*()
-- functions with the server-only read token, after the server has checked the Google sign-in.

create table if not exists public.app_passkeys (
  credential_id text primary key,
  email text not null,
  public_key text not null,
  counter bigint not null default 0,
  transports text[] not null default '{}',
  label text not null default '' check (length(label) <= 120),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists app_passkeys_email on public.app_passkeys (email);

alter table public.app_passkeys enable row level security;
revoke all on public.app_passkeys from anon, authenticated;

create or replace function public.passkey_view(k public.app_passkeys)
returns jsonb language sql stable
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'id', k.credential_id, 'email', k.email, 'publicKey', k.public_key, 'counter', k.counter,
    'transports', to_jsonb(k.transports), 'label', k.label, 'createdAt', k.created_at, 'lastUsedAt', k.last_used_at
  );
$$;
revoke all on function public.passkey_view(public.app_passkeys) from public, anon, authenticated;

create or replace function public.passkey_list(p_token text, p_email text)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  return coalesce((
    select jsonb_agg(public.passkey_view(k) order by k.created_at)
    from public.app_passkeys k where k.email = lower(trim(p_email))
  ), '[]'::jsonb);
end;
$$;

create or replace function public.passkey_add(
  p_token text, p_email text, p_credential_id text, p_public_key text, p_counter bigint, p_transports text[], p_label text
)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  insert into public.app_passkeys (credential_id, email, public_key, counter, transports, label)
  values (p_credential_id, lower(trim(p_email)), p_public_key, coalesce(p_counter, 0), coalesce(p_transports, '{}'), left(coalesce(p_label, ''), 120))
  on conflict (credential_id) do nothing;
  return found;
end;
$$;

-- After a successful unlock: remember the signature counter (a copied key would fall behind it).
create or replace function public.passkey_used(p_token text, p_email text, p_credential_id text, p_counter bigint)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  update public.app_passkeys set counter = greatest(counter, coalesce(p_counter, 0)), last_used_at = now()
  where credential_id = p_credential_id and email = lower(trim(p_email));
  return found;
end;
$$;

create or replace function public.passkey_remove(p_token text, p_email text, p_credential_id text)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  delete from public.app_passkeys where credential_id = p_credential_id and email = lower(trim(p_email));
  return found;
end;
$$;

revoke all on function public.passkey_list(text, text) from public;
revoke all on function public.passkey_add(text, text, text, text, bigint, text[], text) from public;
revoke all on function public.passkey_used(text, text, text, bigint) from public;
revoke all on function public.passkey_remove(text, text, text) from public;
grant execute on function public.passkey_list(text, text) to anon, authenticated;
grant execute on function public.passkey_add(text, text, text, text, bigint, text[], text) to anon, authenticated;
grant execute on function public.passkey_used(text, text, text, bigint) to anon, authenticated;
grant execute on function public.passkey_remove(text, text, text) to anon, authenticated;
