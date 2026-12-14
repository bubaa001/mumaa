-- Goals of the day, the week and the month, written down the Jim Rohn and Brian Tracy way.
--
-- A goal belongs to one period: a day ('2026-12-15'), an ISO week ('2026-W51') or a month ('2026-12').
-- Each of you writes your own, and can mark one "ours" so either of you can tick it off. On a day, one
-- goal can be the frog (Brian Tracy: the most important thing, done first).
--
-- Same lock-down as letters and trading: RLS on with no policies, so nobody reads the table directly.
-- Only the mumaa server reaches it, through the goal_*() functions below, with the server-only read
-- token, and only after it has checked that the visitor is signed in.

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  author_email text not null,
  author_name text not null check (length(trim(author_name)) between 1 and 80),
  horizon text not null check (horizon in ('day', 'week', 'month')),
  period text not null check (period ~ '^\d{4}-(\d{2}-\d{2}|W\d{2}|\d{2})$'),
  body text not null check (length(trim(body)) between 1 and 280),
  why text not null default '' check (length(why) <= 500),
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),
  shared boolean not null default false,
  frog boolean not null default false,
  done_at timestamptz,
  done_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists goals_period on public.goals (horizon, period);

alter table public.goals enable row level security;
revoke all on public.goals from anon, authenticated;

create or replace function public.goal_view(g public.goals)
returns jsonb language sql stable
set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'id', g.id, 'authorEmail', g.author_email, 'authorName', g.author_name,
    'horizon', g.horizon, 'period', g.period, 'body', g.body, 'why', g.why, 'steps', g.steps,
    'shared', g.shared, 'frog', g.frog, 'doneAt', g.done_at, 'doneBy', g.done_by,
    'createdAt', g.created_at, 'updatedAt', g.updated_at
  );
$$;
revoke all on function public.goal_view(public.goals) from public, anon, authenticated;

-- Everything from the last ~400 days: plenty for streaks and looking back, and still small.
create or replace function public.goal_list(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  return coalesce((
    select jsonb_agg(public.goal_view(g) order by g.created_at)
    from public.goals g
    where g.created_at > now() - interval '400 days' or g.done_at is null
  ), '[]'::jsonb);
end;
$$;

create or replace function public.goal_add(
  p_token text, p_author_email text, p_author_name text, p_horizon text, p_period text,
  p_body text, p_why text, p_shared boolean
)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  g public.goals;
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  insert into public.goals (author_email, author_name, horizon, period, body, why, shared)
  values (lower(trim(p_author_email)), trim(p_author_name), p_horizon, p_period, trim(p_body),
          coalesce(trim(p_why), ''), coalesce(p_shared, false))
  returning * into g;
  return public.goal_view(g);
end;
$$;

-- Change a goal: any of body, why, steps, shared, frog, done, period (to carry it forward).
-- Only its writer can change it, or either of you when it is "ours".
create or replace function public.goal_update(p_token text, p_id uuid, p_actor_email text, p_patch jsonb)
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  g public.goals;
  actor text := lower(trim(p_actor_email));
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  select * into g from public.goals where id = p_id for update;
  if not found then return null; end if;
  if g.author_email <> actor and not g.shared then
    raise exception using errcode = 'insufficient_privilege', message = 'Only the person who wrote this goal can change it.';
  end if;

  if p_patch ? 'body' then g.body := trim(p_patch->>'body'); end if;
  if p_patch ? 'why' then g.why := coalesce(trim(p_patch->>'why'), ''); end if;
  if p_patch ? 'steps' then g.steps := p_patch->'steps'; end if;
  if p_patch ? 'shared' and g.author_email = actor then g.shared := (p_patch->>'shared')::boolean; end if;
  if p_patch ? 'period' then
    g.period := p_patch->>'period';
    g.frog := false;
  end if;
  if p_patch ? 'frog' then g.frog := (p_patch->>'frog')::boolean; end if;
  if p_patch ? 'done' then
    if (p_patch->>'done')::boolean then
      g.done_at := coalesce(g.done_at, now()); g.done_by := coalesce(g.done_by, actor);
    else
      g.done_at := null; g.done_by := null;
    end if;
  end if;

  -- One frog per person per day.
  if g.frog then
    update public.goals set frog = false, updated_at = now()
    where id <> g.id and frog and author_email = g.author_email and horizon = g.horizon and period = g.period;
  end if;

  update public.goals set
    body = g.body, why = g.why, steps = g.steps, shared = g.shared, period = g.period, frog = g.frog,
    done_at = g.done_at, done_by = g.done_by, updated_at = now()
  where id = g.id
  returning * into g;
  return public.goal_view(g);
end;
$$;

create or replace function public.goal_delete(p_token text, p_id uuid, p_actor_email text)
returns boolean language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.trader_token_ok('read', p_token) then
    raise exception using errcode = 'insufficient_privilege', message = 'bad token';
  end if;
  delete from public.goals where id = p_id and (author_email = lower(trim(p_actor_email)) or shared);
  return found;
end;
$$;

revoke all on function public.goal_list(text) from public;
revoke all on function public.goal_add(text, text, text, text, text, text, text, boolean) from public;
revoke all on function public.goal_update(text, uuid, text, jsonb) from public;
revoke all on function public.goal_delete(text, uuid, text) from public;
grant execute on function public.goal_list(text) to anon, authenticated;
grant execute on function public.goal_add(text, text, text, text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.goal_update(text, uuid, text, jsonb) to anon, authenticated;
grant execute on function public.goal_delete(text, uuid, text) to anon, authenticated;
