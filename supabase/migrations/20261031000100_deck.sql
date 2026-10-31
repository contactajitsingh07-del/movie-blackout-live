-- Upland Game Deck — generic multiplayer engine storage.
--
-- Every deck game (Fastest Finger, Tambola, Mafia, …) is one row in
-- deck_sessions. The whole game state, including secrets such as Mafia roles
-- or the Spy Grid key, lives in `state` and is never readable by clients.
-- Game rules run server-side (api/deck.ts) and write back through deck_save(),
-- an atomic compare-and-swap on `version`, so concurrent player actions can
-- never overwrite each other. Clients only receive role-filtered views.

create table public.deck_sessions (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  game_id text not null check (game_id ~ '^[a-z0-9-]{2,40}$'),
  host_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'finished', 'cancelled')),
  version int not null default 1,
  state jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz,
  host_seen timestamptz
);
create unique index deck_sessions_active_code_key on public.deck_sessions (code)
  where status in ('lobby', 'playing');
create index deck_sessions_host_idx on public.deck_sessions (host_id, created_at desc);

create table public.deck_members (
  session_id uuid not null references public.deck_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (session_id, user_id)
);
create index deck_members_user_idx on public.deck_members (user_id);

create table public.deck_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.deck_sessions (id) on delete cascade,
  type text not null,
  created_at timestamptz not null default now()
);
create index deck_events_session_idx on public.deck_events (session_id, id);

create table public.deck_results (
  session_id uuid not null references public.deck_sessions (id) on delete cascade,
  user_id uuid not null,
  game_id text not null,
  name text not null,
  points int not null,
  rank int not null,
  ended_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
create index deck_results_ended_idx on public.deck_results (ended_at);

-- ---------------------------------------------------------------------------
-- Security: no direct client access except realtime signals.
-- ---------------------------------------------------------------------------
alter table public.deck_sessions enable row level security;
alter table public.deck_members enable row level security;
alter table public.deck_events enable row level security;
alter table public.deck_results enable row level security;

revoke all on public.deck_sessions, public.deck_members, public.deck_events, public.deck_results from anon, authenticated;

-- Policy subqueries run as the caller, so expose only the columns they need.
grant select (id, host_id) on public.deck_sessions to authenticated;
create policy deck_sessions_host_ids on public.deck_sessions
  for select to authenticated using (host_id = auth.uid());
grant select (session_id, user_id) on public.deck_members to authenticated;
create policy deck_members_self on public.deck_members
  for select to authenticated using (user_id = auth.uid());

grant select on public.deck_events to authenticated;
create policy deck_events_member_or_host on public.deck_events
  for select to authenticated
  using (
    exists (select 1 from public.deck_members m where m.session_id = deck_events.session_id and m.user_id = auth.uid())
    or exists (select 1 from public.deck_sessions s where s.id = deck_events.session_id and s.host_id = auth.uid()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.deck_events;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Room codes are unique across Movie Blackout games and deck sessions.
-- ---------------------------------------------------------------------------
create or replace function private.room_code_taken(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.games where room_code = p_code and status not in ('completed', 'cancelled'))
      or exists (select 1 from public.deck_sessions where code = p_code and status in ('lobby', 'playing'));
$$;

create or replace function private.generate_room_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
  b bytea;
  i int;
  attempt int := 0;
begin
  loop
    code := '';
    while char_length(code) < 6 loop
      b := extensions.gen_random_bytes(16);
      for i in 0..15 loop
        if get_byte(b, i) < 248 and char_length(code) < 6 then
          code := code || substr(alphabet, (get_byte(b, i) % 31) + 1, 1);
        end if;
      end loop;
    end loop;
    exit when not private.room_code_taken(code);
    attempt := attempt + 1;
    if attempt > 20 then
      perform private.raise_err('room_code_exhausted');
    end if;
  end loop;
  return code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Service-only RPCs used by the game server (api/deck.ts).
-- ---------------------------------------------------------------------------
create or replace function public.deck_create(p_host uuid, p_game text, p_title text, p_state jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_code text;
  v_attempt int := 0;
begin
  loop
    begin
      v_code := private.generate_room_code();
      insert into public.deck_sessions (code, game_id, host_id, title, state)
      values (v_code, p_game, p_host, btrim(p_title), p_state || jsonb_build_object('code', v_code))
      returning id into v_id;
      exit;
    exception when unique_violation then
      v_attempt := v_attempt + 1;
      if v_attempt > 5 then raise; end if;
    end;
  end loop;
  update public.deck_sessions set state = state || jsonb_build_object('id', v_id) where id = v_id;
  return jsonb_build_object('id', v_id, 'code', v_code);
end;
$$;

create or replace function public.deck_load(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'code', s.code, 'game_id', s.game_id, 'host_id', s.host_id, 'title', s.title,
    'status', s.status, 'version', s.version, 'state', s.state,
    'host_online', coalesce(s.host_seen > now() - interval '25 seconds', false),
    'online', coalesce((select jsonb_agg(m.user_id) from public.deck_members m
                        where m.session_id = s.id and m.last_seen > now() - interval '25 seconds'), '[]'::jsonb))
  from public.deck_sessions s where s.id = p_id;
$$;

-- Presence heartbeat, throttled so frequent polling doesn't mean frequent writes.
create or replace function public.deck_touch(p_id uuid, p_user uuid, p_host boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_host then
    update public.deck_sessions set host_seen = now()
     where id = p_id and (host_seen is null or host_seen < now() - interval '8 seconds');
  else
    update public.deck_members set last_seen = now()
     where session_id = p_id and user_id = p_user and last_seen < now() - interval '8 seconds';
  end if;
end;
$$;

-- Compare-and-swap: succeeds only if nobody else saved since p_expected.
create or replace function public.deck_save(p_id uuid, p_expected int, p_state jsonb, p_status text, p_events text[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version int;
begin
  update public.deck_sessions
     set state = p_state,
         status = p_status,
         version = version + 1,
         updated_at = now(),
         ended_at = case when p_status in ('finished', 'cancelled') and ended_at is null then now() else ended_at end
   where id = p_id and version = p_expected
  returning version into v_version;
  if v_version is null then
    return null;
  end if;
  insert into public.deck_events (session_id, type)
  select p_id, e from unnest(coalesce(p_events, array['state'])) e;
  return v_version;
end;
$$;

create or replace function public.deck_lookup(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', s.id, 'game_id', s.game_id, 'title', s.title, 'status', s.status, 'host_id', s.host_id)
  from public.deck_sessions s
  where s.code = private.normalize_room_code(p_code) and s.status in ('lobby', 'playing')
  limit 1;
$$;

create or replace function public.deck_add_member(p_id uuid, p_user uuid, p_name text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.deck_members (session_id, user_id, name) values (p_id, p_user, p_name)
  on conflict (session_id, user_id) do update set name = excluded.name;
$$;

create or replace function public.deck_rate(p_key text, p_max int, p_window int)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select private.hit_rate_limit(p_key, p_max, p_window);
$$;

create or replace function public.deck_record_results(p_id uuid, p_rows jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.deck_results (session_id, user_id, game_id, name, points, rank)
  select p_id, (r ->> 'user_id')::uuid, s.game_id, r ->> 'name', (r ->> 'points')::int, (r ->> 'rank')::int
  from jsonb_array_elements(p_rows) r
  cross join public.deck_sessions s
  where s.id = p_id
  on conflict (session_id, user_id) do nothing;
$$;

create or replace function public.deck_host_sessions(p_host uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'code', s.code, 'game_id', s.game_id, 'title', s.title, 'status', s.status,
           'created_at', s.created_at, 'ended_at', s.ended_at,
           'players', (select count(*) from public.deck_members m where m.session_id = s.id))
           order by s.created_at desc), '[]'::jsonb)
  from (select * from public.deck_sessions where host_id = p_host order by created_at desc limit 100) s;
$$;

-- Lunch League: points across every finished game — deck games plus Movie
-- Blackout — keyed by the player's anonymous session id (same device = same
-- player). The most recent display name wins.
create or replace function public.deck_league(p_since timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with rows as (
    select r.user_id, r.name, r.points, r.ended_at, r.rank, r.game_id
    from public.deck_results r
    where r.ended_at >= p_since
    union all
    select p.user_id, p.display_name, coalesce(sum(l.delta), 0)::int, g.ended_at, null::int, 'movie-blackout'
    from public.participants p
    join public.games g on g.id = p.game_id and g.status = 'completed' and g.ended_at >= p_since
    left join public.score_ledger l on l.participant_id = p.id
    where p.status = 'active'
    group by p.user_id, p.display_name, g.ended_at
  ),
  agg as (
    select user_id,
           (array_agg(name order by ended_at desc))[1] as name,
           sum(points)::int as points,
           count(*)::int as games,
           count(*) filter (where rank = 1)::int as wins
    from rows group by user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', user_id, 'name', name, 'points', points, 'games', games, 'wins', wins,
           'rank', rnk) order by rnk, name), '[]'::jsonb)
  from (select *, rank() over (order by points desc, wins desc) as rnk from agg) t;
$$;

revoke execute on function public.deck_create(uuid, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.deck_load(uuid) from public, anon, authenticated;
revoke execute on function public.deck_touch(uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.deck_save(uuid, int, jsonb, text, text[]) from public, anon, authenticated;
revoke execute on function public.deck_lookup(text) from public, anon, authenticated;
revoke execute on function public.deck_add_member(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.deck_rate(text, int, int) from public, anon, authenticated;
revoke execute on function public.deck_record_results(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.deck_host_sessions(uuid) from public, anon, authenticated;
revoke execute on function public.deck_league(timestamptz) from public, anon, authenticated;
revoke execute on function private.room_code_taken(text) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.deck_create(uuid, text, text, jsonb) to service_role;
    grant execute on function public.deck_load(uuid) to service_role;
    grant execute on function public.deck_touch(uuid, uuid, boolean) to service_role;
    grant execute on function public.deck_save(uuid, int, jsonb, text, text[]) to service_role;
    grant execute on function public.deck_lookup(text) to service_role;
    grant execute on function public.deck_add_member(uuid, uuid, text) to service_role;
    grant execute on function public.deck_rate(text, int, int) to service_role;
    grant execute on function public.deck_record_results(uuid, jsonb) to service_role;
    grant execute on function public.deck_host_sessions(uuid) to service_role;
    grant execute on function public.deck_league(timestamptz) to service_role;
  end if;
end;
$$;
