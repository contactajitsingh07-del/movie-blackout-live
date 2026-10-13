-- Movie Blackout Live — internal helpers (never exposed through the API)

-- ---------------------------------------------------------------------------
-- Answer normalization. Mirrored exactly by src/lib/normalize.ts; a parity
-- test runs the same fixtures through both implementations.
--   1. lower-case, fold common Latin accents
--   2. "&" -> "and"
--   3. drop apostrophes, quotes and dots ("M.B.B.S." -> "mbbs")
--   4. every other run of non-alphanumerics -> single space, trim
--   5. drop one leading "the "
-- The comparison key additionally removes all spaces, so "Spider-Man" and
-- "Spiderman" compare equal. There is no fuzzy matching: answers must match
-- the title or an explicitly configured alias.
-- ---------------------------------------------------------------------------
create or replace function private.normalize_answer(raw text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
           btrim(
             regexp_replace(
               regexp_replace(
                 replace(
                   translate(
                     lower(coalesce(raw, '')),
                     'àáâãäåāèéêëēìíîïīòóôõöøōùúûüūýÿñç',
                     'aaaaaaaeeeeeiiiiiooooooouuuuuyync'),
                   '&', ' and '),
                 '[''’‘`".“”]', '', 'g'),
               '[^a-z0-9]+', ' ', 'g')),
           '^the ', '');
$$;

create or replace function private.answer_key(raw text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select replace(private.normalize_answer(raw), ' ', '');
$$;

-- Returns the matched variant (title or alias) or null.
create or replace function private.match_answer(answer text, title text, aliases text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select v
  from unnest(array[title] || coalesce(aliases, '{}')) as v
  where private.answer_key(answer) <> ''
    and private.answer_key(v) = private.answer_key(answer)
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Identity helpers
-- ---------------------------------------------------------------------------
create or replace function private.raise_err(code text, detail text default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception using message = code, detail = coalesce(detail, code), errcode = 'P0001';
end;
$$;

create or replace function private.current_uid()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v uuid := auth.uid();
begin
  if v is null then
    perform private.raise_err('not_authenticated');
  end if;
  return v;
end;
$$;

create or replace function private.is_anonymous()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;

-- Hosts are signed-in, non-anonymous users.
create or replace function private.require_host_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v uuid := private.current_uid();
begin
  if private.is_anonymous() then
    perform private.raise_err('host_login_required');
  end if;
  return v;
end;
$$;

-- Loads a game the caller hosts, row-locked. Unknown and foreign games produce
-- the same error so game ids cannot be probed.
create or replace function private.lock_hosted_game(p_game_id uuid)
returns public.games
language plpgsql
set search_path = ''
as $$
declare
  g public.games;
  v_uid uuid := private.require_host_user();
begin
  select * into g from public.games where id = p_game_id for no key update;
  if not found or g.host_id <> v_uid then
    perform private.raise_err('game_not_found');
  end if;
  return g;
end;
$$;

create or replace function private.client_ip()
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  h json;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    h := null;
  end;
  return coalesce(
    btrim(split_part(h ->> 'x-forwarded-for', ',', 1)),
    h ->> 'x-real-ip',
    'unknown');
end;
$$;

-- Fixed-window counter. Returns false when the limit is exceeded. Callers that
-- must count *failed* attempts return an error payload instead of raising so
-- the increment is committed.
create or replace function private.hit_rate_limit(p_key text, p_max int, p_window_seconds int)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds);
  v_count int;
begin
  insert into private.rate_limits as rl (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = rl.count + 1
  returning count into v_count;
  return v_count <= p_max;
end;
$$;

create or replace function private.emit(p_game_id uuid, p_type text, p_payload jsonb default '{}')
returns void
language sql
set search_path = ''
as $$
  insert into public.game_events (game_id, type, payload) values (p_game_id, p_type, coalesce(p_payload, '{}'));
$$;

create or replace function private.audit(p_game_id uuid, p_action text, p_target text default null, p_meta jsonb default '{}')
returns void
language sql
set search_path = ''
as $$
  insert into public.audit_log (game_id, actor_id, action, target, metadata)
  values (p_game_id, auth.uid(), p_action, p_target, coalesce(p_meta, '{}'));
$$;

-- Cryptographically random room code from an unambiguous 31-character
-- alphabet (no I, L, O, 0, 1). Rejection sampling avoids modulo bias.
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
    exit when not exists (
      select 1 from public.games
      where room_code = code and status not in ('completed', 'cancelled'));
    attempt := attempt + 1;
    if attempt > 20 then
      perform private.raise_err('room_code_exhausted');
    end if;
  end loop;
  return code;
end;
$$;

create or replace function private.normalize_room_code(raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(raw, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- Display names: trimmed, single-spaced, 2-24 chars of letters, digits and a
-- little punctuation. The key is case-insensitive for duplicate detection.
create or replace function private.clean_display_name(raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(btrim(coalesce(raw, '')), '\s+', ' ', 'g');
$$;

create or replace function private.display_name_valid(name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(name) between 2 and 24
     and name ~ '^[[:alnum:]][[:alnum:] ._''-]*$';
$$;

create or replace function private.setting_int(s jsonb, path text[])
returns int
language sql
immutable
set search_path = ''
as $$
  select (s #>> path)::int;
$$;

create or replace function private.setting_bool(s jsonb, path text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce((s #>> path)::boolean, false);
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger question_bank_touch before update on public.question_bank
  for each row execute function private.touch_updated_at();
create trigger game_questions_touch before update on public.game_questions
  for each row execute function private.touch_updated_at();
create trigger games_touch before update on public.games
  for each row execute function private.touch_updated_at();

-- Once a game starts, its questions, order, answer key and scoring are frozen.
create or replace function private.guard_game_questions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.game_status;
  v_game uuid := coalesce(new.game_id, old.game_id);
  v_max int;
begin
  if tg_op = 'UPDATE' and new.game_id <> old.game_id then
    perform private.raise_err('game_locked', 'Questions cannot move between games.');
  end if;
  select status into v_status from public.games where id = v_game;
  -- Parent already gone (cascade delete) — nothing to protect.
  if v_status is null then
    return coalesce(new, old);
  end if;
  if v_status not in ('draft', 'lobby') then
    perform private.raise_err('game_locked',
      'This game has started. Question content, order, answers and scoring are locked; make changes in a new game or draft.');
  end if;
  if tg_op = 'INSERT' then
    select (value #>> '{}')::int into v_max from private.app_settings where key = 'max_questions_per_game';
    if (select count(*) from public.game_questions where game_id = v_game) >= coalesce(v_max, 100) then
      perform private.raise_err('too_many_questions');
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger game_questions_guard
  before insert or update or delete on public.game_questions
  for each row execute function private.guard_game_questions();

create or replace function private.guard_game_config()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.config_locked_at is not null and (
       new.settings is distinct from old.settings
    or new.title is distinct from old.title
    or new.description is distinct from old.description
    or new.question_count is distinct from old.question_count) then
    perform private.raise_err('game_locked',
      'This game has started. Settings and scoring are locked; make changes in a new game or draft.');
  end if;
  if new.host_id <> old.host_id or new.room_code <> old.room_code then
    perform private.raise_err('forbidden');
  end if;
  return new;
end;
$$;

create trigger games_guard_config before update on public.games
  for each row execute function private.guard_game_config();
