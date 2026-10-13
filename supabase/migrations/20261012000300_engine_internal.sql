-- Movie Blackout Live — internal game engine
-- Lock order everywhere: games row (FOR NO KEY UPDATE) before rounds row.
-- NO KEY UPDATE (not plain UPDATE) is used so concurrent foreign-key inserts
-- (submissions, ledger rows) are never blocked into a deadlock.

alter table public.question_bank add column default_order int;
create index question_bank_default_order_idx on public.question_bank (default_order) where owner_id is null;

-- ---------------------------------------------------------------------------
-- Leaderboard: totals from the ledger, stats from scored rounds only.
-- Tie-break: total desc, correct desc, cumulative correct response time asc;
-- anything still equal shares a rank (RANK()).
-- ---------------------------------------------------------------------------
create or replace function private.leaderboard(p_game_id uuid)
returns table (
  participant_id uuid,
  display_name text,
  total int,
  correct int,
  answered int,
  scored_rounds int,
  accuracy numeric,
  avg_correct_ms int,
  cum_correct_ms bigint,
  current_streak int,
  best_streak int,
  bonus int,
  hints_used int,
  rank int
)
language sql
stable
set search_path = ''
as $$
  with scored as (
    select r.id as round_id, r.question_index
    from public.rounds r
    where r.game_id = p_game_id and r.scored_at is not null
  ),
  n as (select count(*)::int as cnt, max(question_index) as last_idx from scored),
  ppl as (
    select p.id, p.display_name
    from public.participants p
    where p.game_id = p_game_id and p.status = 'active'
  ),
  grid as (
    select ppl.id as pid, s.question_index,
           coalesce(sub.is_correct, false) as ok,
           sub.id is not null as did_answer,
           sub.response_ms
    from ppl
    cross join scored s
    left join public.submissions sub
      on sub.round_id = s.round_id and sub.participant_id = ppl.id
  ),
  agg as (
    select pid,
           count(*) filter (where ok) as correct,
           count(*) filter (where did_answer) as answered,
           coalesce(sum(response_ms) filter (where ok), 0) as cum_ms,
           avg(response_ms) filter (where ok) as avg_ms
    from grid
    group by pid
  ),
  islands as (
    select pid, question_index,
           question_index - row_number() over (partition by pid order by question_index) as grp
    from grid
    where ok
  ),
  streaks as (
    select pid, count(*) as len, max(question_index) as last_idx
    from islands
    group by pid, grp
  ),
  st as (
    select s.pid,
           max(s.len) as best,
           max(s.len) filter (where s.last_idx = (select last_idx from n)) as cur
    from streaks s
    group by s.pid
  ),
  led as (
    select l.participant_id as pid,
           sum(l.delta) as total,
           sum(l.delta) filter (where l.kind in ('speed_bonus', 'explanation_bonus')) as bonus
    from public.score_ledger l
    where l.game_id = p_game_id
    group by l.participant_id
  ),
  hints as (
    select h.participant_id as pid, count(*) as cnt
    from public.hint_uses h
    join scored s on s.round_id = h.round_id
    group by h.participant_id
  )
  select ppl.id,
         ppl.display_name,
         coalesce(led.total, 0)::int,
         coalesce(agg.correct, 0)::int,
         coalesce(agg.answered, 0)::int,
         (select cnt from n),
         case when (select cnt from n) > 0
              then round(100.0 * coalesce(agg.correct, 0) / (select cnt from n), 1) end,
         round(agg.avg_ms)::int,
         coalesce(agg.cum_ms, 0)::bigint,
         coalesce(st.cur, 0)::int,
         coalesce(st.best, 0)::int,
         coalesce(led.bonus, 0)::int,
         coalesce(hints.cnt, 0)::int,
         (rank() over (order by coalesce(led.total, 0) desc,
                                coalesce(agg.correct, 0) desc,
                                coalesce(agg.cum_ms, 0) asc))::int
  from ppl
  left join agg on agg.pid = ppl.id
  left join st on st.pid = ppl.id
  left join led on led.pid = ppl.id
  left join hints on hints.pid = ppl.id
  order by 14, 2;
$$;

create or replace function private.leaderboard_json(p_game_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(lb) order by lb.rank, lb.display_name), '[]'::jsonb)
  from private.leaderboard(p_game_id) lb;
$$;

-- ---------------------------------------------------------------------------
-- Question copy helpers
-- ---------------------------------------------------------------------------
create or replace function private.copy_bank_question(p_game_id uuid, p_bank_id uuid, p_position int)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.game_questions (
    game_id, position, source_question_id, movie_title, industry, difficulty, meme_format, teaser,
    image_source, image_path, image_alt, image_width, image_height, clues, emoji_clue, hint,
    accepted_answers, explanation, base_points, time_limit_seconds, explanation_bonus_points, attribution)
  select p_game_id, p_position, q.id, q.movie_title, q.industry, q.difficulty, q.meme_format, q.teaser,
         q.image_source, q.image_path, q.image_alt, q.image_width, q.image_height, q.clues, q.emoji_clue, q.hint,
         q.accepted_answers, q.explanation, q.base_points, q.time_limit_seconds, q.explanation_bonus_points, q.attribution
  from public.question_bank q
  where q.id = p_bank_id
  returning id into v_id;
  return v_id;
end;
$$;

-- Issues that block a game from starting. Most structural rules are already
-- enforced by CHECK constraints; these cover cross-field and game-level rules.
create or replace function private.validate_game(p_game_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  issues jsonb := '[]'::jsonb;
  q record;
  v_count int;
  v_settings jsonb;
begin
  select settings into v_settings from public.games where id = p_game_id;
  if not private.settings_valid(v_settings) then
    issues := issues || jsonb_build_object('position', null, 'field', 'settings', 'message', 'Game settings are invalid.');
  end if;
  select count(*) into v_count from public.game_questions where game_id = p_game_id;
  if v_count = 0 then
    issues := issues || jsonb_build_object('position', null, 'field', 'questions', 'message', 'Add at least one question.');
  end if;
  for q in select * from public.game_questions where game_id = p_game_id order by position loop
    if private.answer_key(q.movie_title) = '' then
      issues := issues || jsonb_build_object('position', q.position, 'field', 'movie_title',
        'message', 'The answer must contain letters or numbers.');
    end if;
    if exists (select 1 from unnest(q.accepted_answers) a where private.answer_key(a) = '') then
      issues := issues || jsonb_build_object('position', q.position, 'field', 'accepted_answers',
        'message', 'An accepted answer variant is empty after normalization.');
    end if;
    if not private.clues_valid(q.clues) then
      issues := issues || jsonb_build_object('position', q.position, 'field', 'clues', 'message', 'At least one clue is required.');
    end if;
    if not private.image_config_valid(q.image_source, q.image_path) then
      issues := issues || jsonb_build_object('position', q.position, 'field', 'image', 'message', 'Image configuration is invalid.');
    end if;
  end loop;
  return issues;
end;
$$;

-- ---------------------------------------------------------------------------
-- Round lifecycle
-- ---------------------------------------------------------------------------
create or replace function private.open_round(p_game_id uuid, p_position int)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  gq public.game_questions;
  v_settings jsonb;
  v_duration int;
  v_now timestamptz := clock_timestamp();
  v_round uuid;
begin
  select settings into v_settings from public.games where id = p_game_id;
  select * into gq from public.game_questions where game_id = p_game_id and position = p_position;
  if not found then
    perform private.raise_err('question_missing');
  end if;
  v_duration := coalesce(gq.time_limit_seconds, private.setting_int(v_settings, '{default_timer_seconds}')) * 1000;
  insert into public.rounds (game_id, game_question_id, question_index, status, duration_ms, started_at, ends_at)
  values (p_game_id, gq.id, p_position, 'open', v_duration, v_now, v_now + make_interval(secs => v_duration / 1000.0))
  returning id into v_round;
  update public.games
     set current_position = p_position, current_round_id = v_round, status = 'in_progress'
   where id = p_game_id;
  perform private.emit(p_game_id, 'question_opened', jsonb_build_object('position', p_position));
  return v_round;
end;
$$;

-- Scores a closed round exactly once. Safe to call repeatedly.
create or replace function private.score_round(p_round_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  r public.rounds;
  gq public.game_questions;
  v_settings jsonb;
  v_penalty int;
  v_speed_on boolean;
  v_speed_max int;
  s record;
  v_points int;
  v_speed int;
begin
  select * into r from public.rounds where id = p_round_id for no key update;
  if r.scored_at is not null or r.status not in ('closed', 'revealed') then
    return;
  end if;
  select * into gq from public.game_questions where id = r.game_question_id;
  select settings into v_settings from public.games where id = r.game_id;
  v_penalty := private.setting_int(v_settings, '{scoring,hint_penalty_percent}');
  v_speed_on := private.setting_bool(v_settings, '{scoring,speed_bonus_enabled}');
  v_speed_max := private.setting_int(v_settings, '{scoring,speed_bonus_max}');

  for s in
    select sub.id, sub.participant_id, sub.is_correct, sub.response_ms,
           exists (select 1 from public.hint_uses h
                   where h.round_id = sub.round_id and h.participant_id = sub.participant_id) as hinted
    from public.submissions sub
    join public.participants p on p.id = sub.participant_id and p.status = 'active'
    where sub.round_id = r.id
  loop
    v_points := 0;
    v_speed := 0;
    if s.is_correct then
      v_points := gq.base_points - case when s.hinted then round(gq.base_points * v_penalty / 100.0)::int else 0 end;
      if v_speed_on and v_speed_max > 0 then
        -- Documented formula: floor(max * remaining_time / duration), using
        -- the server-recorded response time (pauses excluded).
        v_speed := floor(v_speed_max * greatest(0, r.duration_ms - s.response_ms)::numeric / r.duration_ms)::int;
      end if;
      insert into public.score_ledger (game_id, participant_id, round_id, kind, delta, reason, source)
      values (r.game_id, s.participant_id, r.id, 'correct', v_points,
              format('Correct answer on question %s%s', r.question_index, case when s.hinted then ' (hint used)' else '' end),
              'system')
      on conflict (round_id, participant_id, kind) where kind <> 'correction' do nothing;
      if v_speed > 0 then
        insert into public.score_ledger (game_id, participant_id, round_id, kind, delta, reason, source)
        values (r.game_id, s.participant_id, r.id, 'speed_bonus', v_speed,
                format('Speed bonus on question %s', r.question_index), 'system')
        on conflict (round_id, participant_id, kind) where kind <> 'correction' do nothing;
      end if;
    end if;
    update public.submissions set awarded_points = v_points + v_speed, hint_used = s.hinted where id = s.id;
  end loop;

  update public.rounds set scored_at = clock_timestamp() where id = r.id;
  perform private.emit(r.game_id, 'leaderboard_updated', jsonb_build_object('position', r.question_index));
end;
$$;

create or replace function private.reveal_round(p_round_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_game uuid;
  v_pos int;
begin
  update public.rounds set status = 'revealed', revealed_at = clock_timestamp()
   where id = p_round_id and status = 'closed'
  returning game_id, question_index into v_game, v_pos;
  if v_game is null then
    return false;
  end if;
  perform private.emit(v_game, 'answer_revealed', jsonb_build_object('position', v_pos));
  return true;
end;
$$;

-- Caller must hold the games row lock. Returns true if this call closed it.
create or replace function private.close_round(p_round_id uuid, p_require_expired boolean)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  r public.rounds;
  v_now timestamptz := clock_timestamp();
  v_settings jsonb;
begin
  select * into r from public.rounds where id = p_round_id for no key update;
  if r.status not in ('open', 'paused') then
    return false;
  end if;
  if p_require_expired and (r.status <> 'open' or v_now < r.ends_at) then
    return false;
  end if;
  update public.rounds
     set status = 'closed', closed_at = v_now, paused_at = null, remaining_ms = null,
         ends_at = least(ends_at, v_now)
   where id = r.id;
  update public.games set status = 'in_progress' where id = r.game_id and status = 'paused';
  perform private.emit(r.game_id, 'question_closed', jsonb_build_object('position', r.question_index));
  perform private.score_round(r.id);
  select settings into v_settings from public.games where id = r.game_id;
  if v_settings ->> 'reveal_mode' = 'auto' then
    perform private.reveal_round(r.id);
  end if;
  return true;
end;
$$;

create or replace function private.complete_game(p_game_id uuid, p_reason text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- An unfinished round is voided, so final results only use scored questions.
  update public.rounds set status = 'void', closed_at = clock_timestamp()
   where game_id = p_game_id and status in ('open', 'paused');
  update public.games
     set status = 'completed', ended_at = clock_timestamp(), end_reason = p_reason
   where id = p_game_id and status in ('in_progress', 'paused');
  perform private.emit(p_game_id, 'game_ended', jsonb_build_object('reason', p_reason));
end;
$$;

-- Moves to the next question only if the game is still on p_expected, so two
-- simultaneous advance requests can never skip a question.
create or replace function private.advance(p_game_id uuid, p_expected int, p_strict boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  g public.games;
  r public.rounds;
begin
  select * into g from public.games where id = p_game_id for no key update;
  if g.status = 'paused' then
    if p_strict then perform private.raise_err('game_paused'); end if;
    return jsonb_build_object('advanced', false, 'position', g.current_position);
  end if;
  if g.status <> 'in_progress' or g.current_position is distinct from p_expected then
    return jsonb_build_object('advanced', false, 'position', g.current_position);
  end if;
  select * into r from public.rounds where id = g.current_round_id;
  if r.status in ('open', 'paused') then
    if p_strict then perform private.raise_err('round_open'); end if;
    return jsonb_build_object('advanced', false, 'position', g.current_position);
  end if;
  -- Make sure the round we are leaving has been scored.
  perform private.score_round(r.id);
  if g.current_position >= g.question_count then
    perform private.complete_game(g.id, 'finished');
    return jsonb_build_object('advanced', true, 'completed', true, 'position', g.current_position);
  end if;
  perform private.open_round(g.id, g.current_position + 1);
  return jsonb_build_object('advanced', true, 'completed', false, 'position', g.current_position + 1);
end;
$$;

-- Lazy, idempotent state progression. Every state read calls this, so the
-- deadline is enforced by whichever client (or the host) asks first after it
-- passes; the row lock makes concurrent callers serialize.
create or replace function private.tick(p_game_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  g public.games;
  r public.rounds;
  v_now timestamptz := clock_timestamp();
begin
  select * into g from public.games where id = p_game_id;
  if not found or g.status <> 'in_progress' or g.current_round_id is null then
    return;
  end if;
  select * into r from public.rounds where id = g.current_round_id;
  if r.status = 'open' and v_now >= r.ends_at then
    perform 1 from public.games where id = p_game_id for no key update;
    perform private.close_round(r.id, true);
  elsif r.status = 'revealed'
        and g.settings ->> 'advance_mode' = 'auto'
        and v_now >= r.revealed_at + make_interval(secs => private.setting_int(g.settings, '{auto_advance_delay_seconds}')) then
    perform private.advance(g.id, g.current_position, false);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- State builders
-- ---------------------------------------------------------------------------
create or replace function private.public_settings(s jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'default_timer_seconds', s -> 'default_timer_seconds',
    'hints_enabled', s -> 'hints_enabled',
    'allow_answer_change', s -> 'allow_answer_change',
    'max_players', s -> 'max_players',
    'min_players', s -> 'min_players',
    'late_join', s -> 'late_join',
    'advance_mode', s -> 'advance_mode',
    'auto_advance_delay_seconds', s -> 'auto_advance_delay_seconds',
    'reveal_mode', s -> 'reveal_mode',
    'hint_penalty_percent', s -> 'scoring' -> 'hint_penalty_percent',
    'speed_bonus_enabled', s -> 'scoring' -> 'speed_bonus_enabled',
    'speed_bonus_max', s -> 'scoring' -> 'speed_bonus_max',
    'explanation_bonus_enabled', s -> 'scoring' -> 'explanation_bonus_enabled');
$$;

-- Answer-free question payload, safe for every participant.
create or replace function private.public_question(gq public.game_questions, s jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'position', gq.position,
    'industry', gq.industry,
    'difficulty', gq.difficulty,
    'meme_format', gq.meme_format,
    'teaser', gq.teaser,
    'image', jsonb_build_object(
      'source', gq.image_source, 'path', gq.image_path, 'alt', gq.image_alt,
      'width', gq.image_width, 'height', gq.image_height),
    'clues', gq.clues,
    'emoji_clue', gq.emoji_clue,
    'has_hint', private.setting_bool(s, '{hints_enabled}') and coalesce(btrim(gq.hint), '') <> '',
    'points', gq.base_points,
    'explanation_bonus_points', gq.explanation_bonus_points);
$$;

create or replace function private.build_state(p_game_id uuid, p_participant_id uuid, p_role text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  g public.games;
  r public.rounds;
  gq public.game_questions;
  v_now timestamptz := clock_timestamp();
  v_round jsonb := null;
  v_me jsonb := null;
  v_lb jsonb;
  v_players jsonb;
  v_sub public.submissions;
  v_hint text;
  v_count int;
  v_bonus int;
begin
  select * into g from public.games where id = p_game_id;
  v_lb := private.leaderboard_json(p_game_id);

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id,
           'display_name', p.display_name,
           'online', p.last_seen_at > v_now - interval '20 seconds',
           'joined_at', p.joined_at) order by p.joined_at), '[]'::jsonb)
    into v_players
    from public.participants p
   where p.game_id = p_game_id and p.status = 'active';

  if g.current_round_id is not null then
    select * into r from public.rounds where id = g.current_round_id;
    select * into gq from public.game_questions where id = r.game_question_id;
    select count(*) into v_count from public.submissions where round_id = r.id;
    v_round := jsonb_build_object(
      'id', r.id,
      'position', r.question_index,
      'status', r.status,
      'started_at', r.started_at,
      'ends_at', r.ends_at,
      'remaining_ms', case when r.status = 'paused' then r.remaining_ms end,
      'duration_ms', r.duration_ms,
      'closed_at', r.closed_at,
      'revealed_at', r.revealed_at,
      'submission_count', v_count,
      'question', private.public_question(gq, g.settings));
    if r.status = 'revealed' or g.status = 'completed' then
      v_round := v_round || jsonb_build_object('reveal', jsonb_build_object(
        'movie_title', gq.movie_title,
        'explanation', gq.explanation));
    end if;
    if p_participant_id is not null then
      select * into v_sub from public.submissions where round_id = r.id and participant_id = p_participant_id;
      select gq.hint into v_hint
        where exists (select 1 from public.hint_uses h where h.round_id = r.id and h.participant_id = p_participant_id);
      v_round := v_round || jsonb_build_object(
        'my_submission', case when v_sub.id is null then null else jsonb_build_object(
            'answer', v_sub.raw_answer,
            'submitted_at', v_sub.submitted_at,
            'revision', v_sub.revision,
            'locked', not private.setting_bool(g.settings, '{allow_answer_change}') or r.status <> 'open') end,
        'my_hint', v_hint);
      if r.status = 'revealed' then
        select coalesce(sum(delta), 0) into v_bonus from public.score_ledger
         where round_id = r.id and participant_id = p_participant_id and kind = 'explanation_bonus';
        v_round := v_round || jsonb_build_object('my_result', jsonb_build_object(
          'answered', v_sub.id is not null,
          'is_correct', coalesce(v_sub.is_correct, false),
          'points', coalesce(v_sub.awarded_points, 0) + v_bonus));
      end if;
    end if;
  end if;

  if p_participant_id is not null then
    select jsonb_build_object(
             'participant_id', p.id,
             'display_name', p.display_name,
             'total', coalesce(lb ->> 'total', '0')::int,
             'correct', coalesce(lb ->> 'correct', '0')::int,
             'rank', (lb ->> 'rank')::int,
             'current_streak', coalesce(lb ->> 'current_streak', '0')::int,
             'accuracy', lb -> 'accuracy')
      into v_me
      from public.participants p
      left join lateral (
        select e as lb from jsonb_array_elements(v_lb) e
        where (e ->> 'participant_id')::uuid = p.id) x on true
     where p.id = p_participant_id;
  end if;

  return jsonb_build_object(
    'server_now', v_now,
    'role', p_role,
    'game', jsonb_build_object(
      'id', g.id,
      'title', g.title,
      'description', g.description,
      'status', g.status,
      'room_code', g.room_code,
      'current_position', g.current_position,
      'question_count', coalesce(g.question_count,
                                 (select count(*) from public.game_questions q where q.game_id = g.id)),
      'started_at', g.started_at,
      'ended_at', g.ended_at,
      'end_reason', g.end_reason,
      'host_online', coalesce(g.host_last_seen_at > v_now - interval '25 seconds', false),
      'settings', private.public_settings(g.settings)),
    'me', v_me,
    'round', v_round,
    'leaderboard', v_lb,
    'leaderboard_final', g.status = 'completed',
    'players', v_players);
end;
$$;

-- ---------------------------------------------------------------------------
-- Retention
-- ---------------------------------------------------------------------------
create or replace function private.purge_expired()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days int;
  v_games int;
begin
  select (value #>> '{}')::int into v_days from private.app_settings where key = 'retention_days';
  delete from public.games
   where status in ('completed', 'cancelled')
     and coalesce(ended_at, updated_at) < now() - make_interval(days => coalesce(v_days, 90));
  get diagnostics v_games = row_count;
  -- Abandoned drafts/lobbies.
  delete from public.games
   where status in ('draft', 'lobby') and updated_at < now() - make_interval(days => greatest(coalesce(v_days, 90), 30));
  delete from private.rate_limits where window_start < now() - interval '1 day';
  delete from private.client_diagnostics where created_at < now() - interval '30 days';
  delete from public.game_events e
   using public.games g
   where g.id = e.game_id and g.status in ('completed', 'cancelled') and e.created_at < now() - interval '1 day';
  return jsonb_build_object('games_deleted', v_games);
end;
$$;
