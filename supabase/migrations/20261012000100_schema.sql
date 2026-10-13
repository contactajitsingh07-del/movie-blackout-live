-- Movie Blackout Live — core schema
-- Tables live in `public` (exposed through PostgREST but locked down by RLS and
-- column grants). Helper functions and internal bookkeeping live in `private`,
-- which is never exposed through the API.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type public.industry as enum ('Hollywood', 'Bollywood');
create type public.difficulty as enum ('Easy', 'Medium', 'Hard', 'Expert');
create type public.game_status as enum ('draft', 'lobby', 'in_progress', 'paused', 'completed', 'cancelled');
create type public.round_status as enum ('open', 'paused', 'closed', 'revealed', 'void');
create type public.image_source as enum ('asset', 'storage', 'none');

-- ---------------------------------------------------------------------------
-- Pure validation helpers (immutable so they can back CHECK constraints)
-- ---------------------------------------------------------------------------
create or replace function private.clues_valid(c jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(c) = 'array'
     and jsonb_array_length(c) between 1 and 6
     and not exists (
       select 1
       from jsonb_array_elements(c) e
       where jsonb_typeof(e) <> 'object'
          or jsonb_typeof(e -> 'text') is distinct from 'string'
          or char_length(btrim(e ->> 'text')) not between 1 and 500
          or (e ? 'label' and (
                jsonb_typeof(e -> 'label') <> 'string'
                or char_length(e ->> 'label') > 40))
     );
$$;

-- Images are either one of the bundled assets, an object inside this project's
-- `meme-images` storage bucket, or deliberately absent (label fallback).
-- Arbitrary remote URLs are not accepted, which rules out hotlinking and SSRF.
create or replace function private.image_config_valid(src public.image_source, path text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case src
    when 'none' then path is null
    when 'asset' then path ~ '^/assets/memes/[a-z0-9-]{1,60}\.(webp|avif|png|jpg)$'
    when 'storage' then path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|png|jpg)$'
  end;
$$;

create or replace function private.default_settings()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'default_timer_seconds', 45,
    'hints_enabled', true,
    'allow_answer_change', true,
    'max_players', 30,
    'min_players', 1,
    'late_join', false,
    'advance_mode', 'manual',
    'auto_advance_delay_seconds', 12,
    'reveal_mode', 'auto',
    'scoring', jsonb_build_object(
      'hint_penalty_percent', 40,
      'speed_bonus_enabled', false,
      'speed_bonus_max', 20,
      'explanation_bonus_enabled', true
    )
  );
$$;

create or replace function private.settings_valid(s jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if jsonb_typeof(s) <> 'object' or jsonb_typeof(s -> 'scoring') <> 'object' then
    return false;
  end if;
  return
        (s ->> 'default_timer_seconds')::int between 10 and 600
    and jsonb_typeof(s -> 'hints_enabled') = 'boolean'
    and jsonb_typeof(s -> 'allow_answer_change') = 'boolean'
    and (s ->> 'max_players')::int between 1 and 500
    and (s ->> 'min_players')::int between 1 and (s ->> 'max_players')::int
    and jsonb_typeof(s -> 'late_join') = 'boolean'
    and s ->> 'advance_mode' in ('manual', 'auto')
    and (s ->> 'auto_advance_delay_seconds')::int between 3 and 120
    and s ->> 'reveal_mode' in ('auto', 'manual')
    and (s -> 'scoring' ->> 'hint_penalty_percent')::int between 0 and 90
    and jsonb_typeof(s -> 'scoring' -> 'speed_bonus_enabled') = 'boolean'
    and (s -> 'scoring' ->> 'speed_bonus_max')::int between 0 and 500
    and jsonb_typeof(s -> 'scoring' -> 'explanation_bonus_enabled') = 'boolean';
exception when others then
  return false;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles (hosts only; players are anonymous sessions scoped to one game)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(btrim(display_name)) between 1 and 60),
  role text not null default 'host' check (role in ('host', 'admin')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Question bank. Built-in seed questions have owner_id = null.
-- ---------------------------------------------------------------------------
create table public.question_bank (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  slug text unique check (slug ~ '^[A-Za-z0-9_-]{1,40}$'),
  movie_title text not null check (char_length(btrim(movie_title)) between 1 and 200),
  industry public.industry not null,
  difficulty public.difficulty not null default 'Hard',
  meme_format text not null check (char_length(btrim(meme_format)) between 1 and 120),
  teaser text check (char_length(teaser) <= 200),
  image_source public.image_source not null default 'none',
  image_path text,
  image_alt text check (char_length(image_alt) <= 400),
  image_width int check (image_width between 1 and 8192),
  image_height int check (image_height between 1 and 8192),
  clues jsonb not null,
  emoji_clue text check (char_length(emoji_clue) <= 60),
  hint text check (char_length(hint) <= 400),
  accepted_answers text[] not null default '{}' check (cardinality(accepted_answers) <= 25),
  explanation text check (char_length(explanation) <= 1000),
  base_points int not null default 100 check (base_points between 10 and 1000),
  time_limit_seconds int check (time_limit_seconds between 10 and 600),
  explanation_bonus_points int not null default 20 check (explanation_bonus_points between 0 and 200),
  attribution text check (char_length(attribution) <= 400),
  status text not null default 'published' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint question_bank_clues_valid check (private.clues_valid(clues)),
  constraint question_bank_image_valid check (private.image_config_valid(image_source, image_path)),
  constraint question_bank_image_alt check (image_source = 'none' or char_length(btrim(coalesce(image_alt, ''))) > 0)
);
create index question_bank_owner_idx on public.question_bank (owner_id, created_at);

-- ---------------------------------------------------------------------------
-- Games
-- ---------------------------------------------------------------------------
create table public.games (
  id uuid primary key default gen_random_uuid(),
  room_code text not null check (room_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  host_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text check (char_length(description) <= 500),
  status public.game_status not null default 'draft',
  settings jsonb not null default private.default_settings(),
  config_locked_at timestamptz,
  question_count int,
  current_position int,
  current_round_id uuid,
  host_last_seen_at timestamptz,
  end_reason text check (end_reason in ('finished', 'ended_by_host', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  constraint games_settings_valid check (private.settings_valid(settings))
);
-- A room code may only be reused once its previous game is finished.
create unique index games_active_room_code_key on public.games (room_code)
  where status not in ('completed', 'cancelled');
create index games_host_idx on public.games (host_id, created_at desc);
create index games_ended_idx on public.games (ended_at) where ended_at is not null;

-- Immutable per-game question snapshots. Editing the bank never changes these.
create table public.game_questions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  position int not null check (position between 1 and 200),
  source_question_id uuid references public.question_bank (id) on delete set null,
  movie_title text not null check (char_length(btrim(movie_title)) between 1 and 200),
  industry public.industry not null,
  difficulty public.difficulty not null default 'Hard',
  meme_format text not null check (char_length(btrim(meme_format)) between 1 and 120),
  teaser text check (char_length(teaser) <= 200),
  image_source public.image_source not null default 'none',
  image_path text,
  image_alt text check (char_length(image_alt) <= 400),
  image_width int check (image_width between 1 and 8192),
  image_height int check (image_height between 1 and 8192),
  clues jsonb not null,
  emoji_clue text check (char_length(emoji_clue) <= 60),
  hint text check (char_length(hint) <= 400),
  accepted_answers text[] not null default '{}' check (cardinality(accepted_answers) <= 25),
  explanation text check (char_length(explanation) <= 1000),
  base_points int not null default 100 check (base_points between 10 and 1000),
  time_limit_seconds int check (time_limit_seconds between 10 and 600),
  explanation_bonus_points int not null default 20 check (explanation_bonus_points between 0 and 200),
  attribution text check (char_length(attribution) <= 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_questions_position_key unique (game_id, position) deferrable initially deferred,
  constraint game_questions_clues_valid check (private.clues_valid(clues)),
  constraint game_questions_image_valid check (private.image_config_valid(image_source, image_path)),
  constraint game_questions_image_alt check (image_source = 'none' or char_length(btrim(coalesce(image_alt, ''))) > 0)
);

-- ---------------------------------------------------------------------------
-- Participants (one row per anonymous session per game)
-- ---------------------------------------------------------------------------
create table public.participants (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 24),
  display_name_key text not null,
  status text not null default 'active' check (status in ('active', 'removed')),
  rules_accepted_at timestamptz not null,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint participants_game_user_key unique (game_id, user_id)
);
create unique index participants_active_name_key on public.participants (game_id, display_name_key)
  where status = 'active';
create index participants_user_idx on public.participants (user_id);

-- ---------------------------------------------------------------------------
-- Rounds: one per question played. The deadline lives here and only here.
-- ---------------------------------------------------------------------------
create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  game_question_id uuid not null references public.game_questions (id) on delete cascade,
  question_index int not null,
  status public.round_status not null default 'open',
  duration_ms int not null check (duration_ms between 10000 and 600000),
  started_at timestamptz not null,
  ends_at timestamptz not null,
  paused_at timestamptz,
  remaining_ms int check (remaining_ms >= 0),
  total_paused_ms bigint not null default 0,
  closed_at timestamptz,
  revealed_at timestamptz,
  scored_at timestamptz,
  constraint rounds_game_index_key unique (game_id, question_index)
);
alter table public.games
  add constraint games_current_round_fk foreign key (current_round_id)
  references public.rounds (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Submissions: at most one live row per participant per round.
-- ---------------------------------------------------------------------------
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  round_id uuid not null references public.rounds (id) on delete cascade,
  participant_id uuid not null references public.participants (id) on delete cascade,
  raw_answer text not null check (char_length(raw_answer) between 1 and 120),
  normalized_answer text not null,
  is_correct boolean not null,
  matched_variant text,
  hint_used boolean not null default false,
  first_submitted_at timestamptz not null,
  submitted_at timestamptz not null,
  revision int not null default 1 check (revision between 1 and 20),
  response_ms int not null check (response_ms >= 0),
  awarded_points int check (awarded_points >= 0),
  constraint submissions_round_participant_key unique (round_id, participant_id)
);
create index submissions_game_idx on public.submissions (game_id, participant_id);

create table public.hint_uses (
  round_id uuid not null references public.rounds (id) on delete cascade,
  participant_id uuid not null references public.participants (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  used_at timestamptz not null default now(),
  primary key (round_id, participant_id)
);

-- ---------------------------------------------------------------------------
-- Score ledger: every point has a reason. Automatic awards are unique per
-- (round, participant, kind), so replays and double-closes cannot double-pay.
-- ---------------------------------------------------------------------------
create table public.score_ledger (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  participant_id uuid not null references public.participants (id) on delete cascade,
  round_id uuid references public.rounds (id) on delete cascade,
  kind text not null check (kind in ('correct', 'speed_bonus', 'explanation_bonus', 'correction')),
  delta int not null check (delta <> 0 and delta between -1000 and 1000),
  reason text not null check (char_length(btrim(reason)) between 1 and 300),
  source text not null check (source in ('system', 'host')),
  actor_id uuid,
  created_at timestamptz not null default now(),
  constraint score_ledger_auto_positive check (kind = 'correction' or delta > 0),
  constraint score_ledger_round_required check (kind = 'correction' or round_id is not null)
);
create unique index score_ledger_once_key on public.score_ledger (round_id, participant_id, kind)
  where kind <> 'correction';
create index score_ledger_game_idx on public.score_ledger (game_id, participant_id);

-- ---------------------------------------------------------------------------
-- Audit log, realtime signal table, diagnostics, rate limits, app settings
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  game_id uuid references public.games (id) on delete cascade,
  actor_id uuid,
  action text not null,
  target text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_log_game_idx on public.audit_log (game_id, created_at);

-- Clients subscribe to inserts on this table and then re-fetch their own
-- role-filtered state. Payloads never contain private data.
create table public.game_events (
  id bigint generated always as identity primary key,
  game_id uuid not null references public.games (id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index game_events_game_idx on public.game_events (game_id, id);

create table private.client_diagnostics (
  id bigint generated always as identity primary key,
  game_id uuid,
  user_id uuid,
  kind text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table private.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null,
  primary key (key, window_start)
);

create table private.app_settings (
  key text primary key,
  value jsonb not null
);
insert into private.app_settings (key, value) values
  ('retention_days', '90'::jsonb),
  ('max_questions_per_game', '100'::jsonb);
