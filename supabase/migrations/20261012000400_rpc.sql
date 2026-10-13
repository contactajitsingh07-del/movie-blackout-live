-- Movie Blackout Live — public RPC surface (called through PostgREST /rpc).
-- Every function is SECURITY DEFINER with an empty search_path and performs
-- its own authorization: host identity, room membership, game status, round
-- deadline and submission uniqueness are all checked here, on the server.

-- ===========================================================================
-- Host: account & game setup
-- ===========================================================================
create or replace function public.host_bootstrap(p_display_name text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_host_user();
  v_name text := nullif(left(btrim(coalesce(p_display_name, '')), 60), '');
begin
  insert into public.profiles (id, display_name, role)
  values (v_uid, v_name, 'host')
  on conflict (id) do update
    set display_name = coalesce(excluded.display_name, public.profiles.display_name);
  return (select to_jsonb(p) from public.profiles p where p.id = v_uid);
end;
$$;

create or replace function public.host_create_game(
  p_title text,
  p_description text default null,
  p_settings jsonb default null,
  p_question_ids uuid[] default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_host_user();
  v_settings jsonb := private.default_settings();
  v_game uuid;
  v_pos int := 0;
  q record;
  v_attempt int := 0;
begin
  if not private.hit_rate_limit('create:' || v_uid, 40, 3600) then
    perform private.raise_err('rate_limited');
  end if;
  perform public.host_bootstrap(null);
  if p_settings is not null then
    v_settings := v_settings || (p_settings - 'scoring')
      || jsonb_build_object('scoring', (v_settings -> 'scoring') || coalesce(p_settings -> 'scoring', '{}'::jsonb));
  end if;
  if not private.settings_valid(v_settings) then
    perform private.raise_err('invalid_settings');
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 120 then
    perform private.raise_err('invalid_title');
  end if;

  loop
    begin
      insert into public.games (room_code, host_id, title, description, settings)
      values (private.generate_room_code(), v_uid, btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''), v_settings)
      returning id into v_game;
      exit;
    exception when unique_violation then
      v_attempt := v_attempt + 1;
      if v_attempt > 5 then raise; end if;
    end;
  end loop;

  if p_question_ids is null then
    for q in
      select id from public.question_bank
      where owner_id is null and status = 'published'
      order by default_order nulls last, created_at
    loop
      v_pos := v_pos + 1;
      perform private.copy_bank_question(v_game, q.id, v_pos);
    end loop;
  else
    for q in
      select b.id
      from unnest(p_question_ids) with ordinality as u(id, ord)
      join public.question_bank b on b.id = u.id
      where (b.owner_id is null and b.status = 'published') or b.owner_id = v_uid
      order by u.ord
    loop
      v_pos := v_pos + 1;
      perform private.copy_bank_question(v_game, q.id, v_pos);
    end loop;
  end if;

  perform private.audit(v_game, 'game_created', null, jsonb_build_object('questions', v_pos));
  return v_game;
end;
$$;

create or replace function public.host_add_bank_questions(p_game_id uuid, p_question_ids uuid[])
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  v_pos int;
  v_added int := 0;
  q record;
begin
  select coalesce(max(position), 0) into v_pos from public.game_questions where game_id = g.id;
  for q in
    select b.id
    from unnest(p_question_ids) with ordinality as u(id, ord)
    join public.question_bank b on b.id = u.id
    where (b.owner_id is null and b.status = 'published') or b.owner_id = g.host_id
    order by u.ord
  loop
    v_pos := v_pos + 1;
    v_added := v_added + 1;
    perform private.copy_bank_question(g.id, q.id, v_pos);
  end loop;
  return v_added;
end;
$$;

create or replace function public.host_reorder_questions(p_game_id uuid, p_ordered_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  v_total int;
begin
  select count(*) into v_total from public.game_questions where game_id = g.id;
  if v_total <> cardinality(p_ordered_ids)
     or v_total <> (select count(distinct x) from unnest(p_ordered_ids) x)
     or exists (select 1 from unnest(p_ordered_ids) x
                where not exists (select 1 from public.game_questions q where q.id = x and q.game_id = g.id)) then
    perform private.raise_err('invalid_order');
  end if;
  set constraints public.game_questions_position_key deferred;
  update public.game_questions q
     set position = u.ord
    from unnest(p_ordered_ids) with ordinality as u(id, ord)
   where q.id = u.id and q.position <> u.ord;
end;
$$;

create or replace function private.compact_positions(p_game_id uuid)
returns void
language sql
set search_path = ''
as $$
  set constraints public.game_questions_position_key deferred;
  update public.game_questions q
     set position = s.rn
    from (select id, row_number() over (order by position, created_at) as rn
            from public.game_questions where game_id = p_game_id) s
   where q.id = s.id and q.position <> s.rn;
$$;

create or replace function public.host_duplicate_question(p_question_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  src public.game_questions;
  g public.games;
  v_id uuid;
begin
  select * into src from public.game_questions where id = p_question_id;
  if not found then perform private.raise_err('question_not_found'); end if;
  g := private.lock_hosted_game(src.game_id);
  set constraints public.game_questions_position_key deferred;
  update public.game_questions set position = position + 1
   where game_id = g.id and position > src.position;
  insert into public.game_questions (
    game_id, position, source_question_id, movie_title, industry, difficulty, meme_format, teaser,
    image_source, image_path, image_alt, image_width, image_height, clues, emoji_clue, hint,
    accepted_answers, explanation, base_points, time_limit_seconds, explanation_bonus_points, attribution)
  values (
    g.id, src.position + 1, src.source_question_id, src.movie_title, src.industry, src.difficulty, src.meme_format, src.teaser,
    src.image_source, src.image_path, src.image_alt, src.image_width, src.image_height, src.clues, src.emoji_clue, src.hint,
    src.accepted_answers, src.explanation, src.base_points, src.time_limit_seconds, src.explanation_bonus_points, src.attribution)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.host_delete_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game uuid;
  g public.games;
begin
  select game_id into v_game from public.game_questions where id = p_question_id;
  if v_game is null then perform private.raise_err('question_not_found'); end if;
  g := private.lock_hosted_game(v_game);
  delete from public.game_questions where id = p_question_id;
  perform private.compact_positions(g.id);
end;
$$;

create or replace function public.host_save_question_to_bank(p_question_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_host_user();
  src public.game_questions;
  v_id uuid;
begin
  select q.* into src from public.game_questions q
    join public.games g on g.id = q.game_id
   where q.id = p_question_id and g.host_id = v_uid;
  if not found then perform private.raise_err('question_not_found'); end if;
  insert into public.question_bank (
    owner_id, movie_title, industry, difficulty, meme_format, teaser, image_source, image_path, image_alt,
    image_width, image_height, clues, emoji_clue, hint, accepted_answers, explanation, base_points,
    time_limit_seconds, explanation_bonus_points, attribution, status)
  values (
    v_uid, src.movie_title, src.industry, src.difficulty, src.meme_format, src.teaser, src.image_source, src.image_path, src.image_alt,
    src.image_width, src.image_height, src.clues, src.emoji_clue, src.hint, src.accepted_answers, src.explanation, src.base_points,
    src.time_limit_seconds, src.explanation_bonus_points, src.attribution, 'published')
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.host_validate_game(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_host_user();
  g public.games;
  v_players int;
begin
  select * into g from public.games where id = p_game_id and host_id = v_uid;
  if not found then perform private.raise_err('game_not_found'); end if;
  select count(*) into v_players from public.participants where game_id = g.id and status = 'active';
  return jsonb_build_object(
    'issues', private.validate_game(g.id),
    'question_count', (select count(*) from public.game_questions where game_id = g.id),
    'player_count', v_players,
    'min_players', private.setting_int(g.settings, '{min_players}'),
    'max_players', private.setting_int(g.settings, '{max_players}'));
end;
$$;

create or replace function public.host_open_lobby(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
begin
  if g.status = 'lobby' then return; end if;
  if g.status <> 'draft' then perform private.raise_err('invalid_status'); end if;
  update public.games set status = 'lobby' where id = g.id;
  perform private.audit(g.id, 'lobby_opened');
  perform private.emit(g.id, 'lobby_updated');
end;
$$;

create or replace function public.host_remove_participant(p_game_id uuid, p_participant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  v_name text;
begin
  update public.participants set status = 'removed'
   where id = p_participant_id and game_id = g.id and status = 'active'
  returning display_name into v_name;
  if v_name is null then perform private.raise_err('participant_not_found'); end if;
  perform private.audit(g.id, 'participant_removed', p_participant_id::text, jsonb_build_object('name', v_name));
  perform private.emit(g.id, 'player_left', jsonb_build_object('name', v_name));
end;
$$;

-- ===========================================================================
-- Host: live control
-- ===========================================================================
create or replace function public.host_start_game(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  v_issues jsonb;
  v_players int;
  v_count int;
begin
  if g.status = 'draft' then perform private.raise_err('open_lobby_first'); end if;
  if g.status <> 'lobby' then perform private.raise_err('game_already_started'); end if;
  v_issues := private.validate_game(g.id);
  if jsonb_array_length(v_issues) > 0 then
    perform private.raise_err('game_invalid', v_issues::text);
  end if;
  select count(*) into v_players from public.participants where game_id = g.id and status = 'active';
  if v_players < private.setting_int(g.settings, '{min_players}') then
    perform private.raise_err('not_enough_players');
  end if;
  perform private.compact_positions(g.id);
  select count(*) into v_count from public.game_questions where game_id = g.id;
  update public.games
     set status = 'in_progress', config_locked_at = clock_timestamp(), started_at = clock_timestamp(),
         question_count = v_count
   where id = g.id;
  perform private.audit(g.id, 'game_started', null, jsonb_build_object('players', v_players, 'questions', v_count));
  perform private.emit(g.id, 'game_started');
  perform private.open_round(g.id, 1);
  return jsonb_build_object('started', true, 'question_count', v_count);
end;
$$;

create or replace function public.host_pause_round(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  r public.rounds;
  v_now timestamptz := clock_timestamp();
  v_remaining int;
begin
  select * into r from public.rounds where id = g.current_round_id for no key update;
  if r.id is null or r.status <> 'open' then perform private.raise_err('round_not_open'); end if;
  v_remaining := floor(extract(epoch from (r.ends_at - v_now)) * 1000)::int;
  if v_remaining <= 0 then
    perform private.close_round(r.id, true);
    perform private.raise_err('round_closed');
  end if;
  update public.rounds set status = 'paused', paused_at = v_now, remaining_ms = v_remaining where id = r.id;
  update public.games set status = 'paused' where id = g.id;
  perform private.audit(g.id, 'round_paused', r.id::text, jsonb_build_object('remaining_ms', v_remaining));
  perform private.emit(g.id, 'timer_changed', jsonb_build_object('status', 'paused'));
  return jsonb_build_object('remaining_ms', v_remaining);
end;
$$;

create or replace function public.host_resume_round(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  r public.rounds;
  v_now timestamptz := clock_timestamp();
  v_ends timestamptz;
begin
  select * into r from public.rounds where id = g.current_round_id for no key update;
  if r.id is null or r.status <> 'paused' then perform private.raise_err('round_not_paused'); end if;
  v_ends := v_now + make_interval(secs => r.remaining_ms / 1000.0);
  update public.rounds
     set status = 'open', ends_at = v_ends, paused_at = null, remaining_ms = null,
         total_paused_ms = total_paused_ms + floor(extract(epoch from (v_now - r.paused_at)) * 1000)::bigint
   where id = r.id;
  update public.games set status = 'in_progress' where id = g.id;
  perform private.audit(g.id, 'round_resumed', r.id::text);
  perform private.emit(g.id, 'timer_changed', jsonb_build_object('status', 'open'));
  return jsonb_build_object('ends_at', v_ends);
end;
$$;

-- Closes submissions early (e.g. everyone has answered).
create or replace function public.host_close_round(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  v_closed boolean;
begin
  if g.current_round_id is null then perform private.raise_err('round_not_open'); end if;
  v_closed := private.close_round(g.current_round_id, false);
  if v_closed then
    perform private.audit(g.id, 'round_closed_by_host', g.current_round_id::text);
  end if;
  return jsonb_build_object('closed', v_closed);
end;
$$;

create or replace function public.host_reveal_round(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  r public.rounds;
  v_done boolean;
begin
  select * into r from public.rounds where id = g.current_round_id for no key update;
  if r.id is null then perform private.raise_err('round_not_open'); end if;
  if r.status in ('open', 'paused') then perform private.raise_err('round_open'); end if;
  perform private.score_round(r.id);
  v_done := private.reveal_round(r.id);
  return jsonb_build_object('revealed', true, 'changed', v_done);
end;
$$;

create or replace function public.host_advance(p_game_id uuid, p_expected_position int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  v_result jsonb;
begin
  v_result := private.advance(g.id, p_expected_position, true);
  if (v_result ->> 'advanced')::boolean then
    perform private.audit(g.id, 'advanced', null, v_result);
  end if;
  return v_result;
end;
$$;

create or replace function public.host_end_game(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
begin
  if g.status in ('completed', 'cancelled') then
    return jsonb_build_object('status', g.status);
  end if;
  if g.status in ('draft', 'lobby') then
    update public.games set status = 'cancelled', ended_at = clock_timestamp(), end_reason = 'cancelled' where id = g.id;
    perform private.emit(g.id, 'game_ended', jsonb_build_object('reason', 'cancelled'));
    perform private.audit(g.id, 'game_cancelled');
    return jsonb_build_object('status', 'cancelled');
  end if;
  perform private.complete_game(g.id, 'ended_by_host');
  perform private.audit(g.id, 'game_ended_by_host');
  return jsonb_build_object('status', 'completed');
end;
$$;

create or replace function public.host_award_explanation_bonus(p_game_id uuid, p_round_id uuid, p_participant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  r public.rounds;
  gq public.game_questions;
  v_ok boolean;
  v_id bigint;
begin
  if not private.setting_bool(g.settings, '{scoring,explanation_bonus_enabled}') then
    perform private.raise_err('bonus_disabled');
  end if;
  select * into r from public.rounds where id = p_round_id and game_id = g.id;
  if not found then perform private.raise_err('round_not_found'); end if;
  if r.status not in ('closed', 'revealed') or r.scored_at is null then
    perform private.raise_err('round_open');
  end if;
  select * into gq from public.game_questions where id = r.game_question_id;
  if gq.explanation_bonus_points <= 0 then perform private.raise_err('bonus_disabled'); end if;
  select s.is_correct into v_ok
    from public.submissions s
    join public.participants p on p.id = s.participant_id and p.status = 'active'
   where s.round_id = r.id and s.participant_id = p_participant_id;
  if not coalesce(v_ok, false) then perform private.raise_err('bonus_requires_correct'); end if;
  insert into public.score_ledger (game_id, participant_id, round_id, kind, delta, reason, source, actor_id)
  values (g.id, p_participant_id, r.id, 'explanation_bonus', gq.explanation_bonus_points,
          format('Explanation bonus on question %s', r.question_index), 'host', auth.uid())
  on conflict (round_id, participant_id, kind) where kind <> 'correction' do nothing
  returning id into v_id;
  if v_id is not null then
    perform private.audit(g.id, 'explanation_bonus', p_participant_id::text,
      jsonb_build_object('round_id', r.id, 'points', gq.explanation_bonus_points));
    perform private.emit(g.id, 'leaderboard_updated');
  end if;
  return jsonb_build_object('awarded', v_id is not null);
end;
$$;

create or replace function public.host_adjust_score(p_game_id uuid, p_participant_id uuid, p_delta int, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.lock_hosted_game(p_game_id);
  v_total int;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if g.status not in ('in_progress', 'paused', 'completed') then perform private.raise_err('invalid_status'); end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 1000 then perform private.raise_err('invalid_delta'); end if;
  if char_length(v_reason) not between 3 and 300 then perform private.raise_err('reason_required'); end if;
  if not exists (select 1 from public.participants where id = p_participant_id and game_id = g.id and status = 'active') then
    perform private.raise_err('participant_not_found');
  end if;
  select coalesce(sum(delta), 0) into v_total from public.score_ledger
   where game_id = g.id and participant_id = p_participant_id;
  if v_total + p_delta < 0 then perform private.raise_err('negative_total'); end if;
  insert into public.score_ledger (game_id, participant_id, kind, delta, reason, source, actor_id)
  values (g.id, p_participant_id, 'correction', p_delta, v_reason, 'host', auth.uid());
  perform private.audit(g.id, 'score_corrected', p_participant_id::text,
    jsonb_build_object('delta', p_delta, 'reason', v_reason));
  perform private.emit(g.id, 'leaderboard_updated');
  return jsonb_build_object('total', v_total + p_delta);
end;
$$;

-- ===========================================================================
-- State reads (these also drive lazy deadline enforcement via tick)
-- ===========================================================================
create or replace function public.get_game_state(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_uid();
  g public.games;
  p public.participants;
  v_now timestamptz := clock_timestamp();
begin
  begin
    perform private.tick(p_game_id);
  exception when others then
    raise warning 'tick failed for %: %', p_game_id, sqlerrm;
  end;
  select * into g from public.games where id = p_game_id;
  if not found then perform private.raise_err('game_not_found'); end if;
  if g.host_id = v_uid then
    if g.host_last_seen_at is null or g.host_last_seen_at < v_now - interval '5 seconds' then
      update public.games set host_last_seen_at = v_now where id = g.id;
    end if;
    return private.build_state(g.id, null, 'host');
  end if;
  select * into p from public.participants where game_id = g.id and user_id = v_uid;
  if not found then perform private.raise_err('game_not_found'); end if;
  if p.status = 'removed' then perform private.raise_err('removed_from_game'); end if;
  if p.last_seen_at < v_now - interval '5 seconds' then
    update public.participants set last_seen_at = v_now where id = p.id;
    if p.last_seen_at < v_now - interval '20 seconds' then
      perform private.emit(g.id, 'player_online', jsonb_build_object('name', p.display_name));
    end if;
  end if;
  return private.build_state(g.id, p.id, 'player');
end;
$$;

create or replace function public.get_host_state(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_host_user();
  g public.games;
  r public.rounds;
  gq public.game_questions;
  v_now timestamptz := clock_timestamp();
  v_state jsonb;
  v_host jsonb;
begin
  begin
    perform private.tick(p_game_id);
  exception when others then
    raise warning 'tick failed for %: %', p_game_id, sqlerrm;
  end;
  select * into g from public.games where id = p_game_id and host_id = v_uid;
  if not found then perform private.raise_err('game_not_found'); end if;
  if g.host_last_seen_at is null or g.host_last_seen_at < v_now - interval '5 seconds' then
    update public.games set host_last_seen_at = v_now where id = g.id;
  end if;
  v_state := private.build_state(g.id, null, 'host');

  v_host := jsonb_build_object(
    'settings', g.settings,
    'config_locked', g.config_locked_at is not null,
    'participants', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', p.id, 'display_name', p.display_name, 'status', p.status,
               'joined_at', p.joined_at, 'last_seen_at', p.last_seen_at,
               'online', p.last_seen_at > v_now - interval '20 seconds') order by p.joined_at), '[]'::jsonb)
      from public.participants p where p.game_id = g.id),
    'questions', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', q.id, 'position', q.position, 'movie_title', q.movie_title,
               'industry', q.industry, 'meme_format', q.meme_format,
               'round_status', rr.status) order by q.position), '[]'::jsonb)
      from public.game_questions q
      left join public.rounds rr on rr.game_question_id = q.id
      where q.game_id = g.id),
    'corrections', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'participant_id', l.participant_id, 'delta', l.delta, 'reason', l.reason,
               'kind', l.kind, 'created_at', l.created_at) order by l.created_at desc), '[]'::jsonb)
      from public.score_ledger l where l.game_id = g.id and l.source = 'host'));

  if g.current_round_id is not null then
    select * into r from public.rounds where id = g.current_round_id;
    select * into gq from public.game_questions where id = r.game_question_id;
    v_host := v_host || jsonb_build_object(
      'answer_key', jsonb_build_object(
        'movie_title', gq.movie_title,
        'accepted_answers', to_jsonb(gq.accepted_answers),
        'hint', gq.hint,
        'explanation', gq.explanation),
      'submissions', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'participant_id', p.id,
                 'display_name', p.display_name,
                 'answer', s.raw_answer,
                 'is_correct', s.is_correct,
                 'submitted_at', s.submitted_at,
                 'revision', s.revision,
                 'response_ms', s.response_ms,
                 'hint_used', exists (select 1 from public.hint_uses h where h.round_id = r.id and h.participant_id = p.id),
                 'awarded_points', s.awarded_points,
                 'bonus_awarded', exists (select 1 from public.score_ledger l
                                          where l.round_id = r.id and l.participant_id = p.id and l.kind = 'explanation_bonus'))
                 order by s.submitted_at), '[]'::jsonb)
        from public.submissions s
        join public.participants p on p.id = s.participant_id
        where s.round_id = r.id and p.status = 'active'));
  end if;
  return v_state || jsonb_build_object('host', v_host);
end;
$$;

create or replace function public.get_results(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_uid();
  g public.games;
  v_pid uuid;
  v_is_host boolean;
  v_players jsonb;
  v_questions jsonb;
  v_mine jsonb := null;
  v_matrix jsonb := null;
begin
  select * into g from public.games where id = p_game_id;
  if not found then perform private.raise_err('game_not_found'); end if;
  v_is_host := g.host_id = v_uid;
  if not v_is_host then
    select id into v_pid from public.participants where game_id = g.id and user_id = v_uid and status = 'active';
    if v_pid is null then perform private.raise_err('game_not_found'); end if;
  end if;
  if g.status <> 'completed' then perform private.raise_err('results_not_ready'); end if;

  with scored as (
    select r.id as round_id, q.position, q.industry
    from public.rounds r join public.game_questions q on q.id = r.game_question_id
    where r.game_id = g.id and r.scored_at is not null
  ),
  cat as (
    select p.id as pid,
           count(*) filter (where s.industry = 'Hollywood') as hw_total,
           count(*) filter (where s.industry = 'Hollywood' and sub.is_correct) as hw_correct,
           count(*) filter (where s.industry = 'Bollywood') as bw_total,
           count(*) filter (where s.industry = 'Bollywood' and sub.is_correct) as bw_correct,
           count(*) filter (where sub.id is not null and not sub.is_correct) as incorrect,
           count(*) filter (where sub.id is null) as unanswered
    from public.participants p
    cross join scored s
    left join public.submissions sub on sub.round_id = s.round_id and sub.participant_id = p.id
    where p.game_id = g.id and p.status = 'active'
    group by p.id
  )
  select coalesce(jsonb_agg(to_jsonb(lb) || jsonb_build_object(
           'hollywood_correct', coalesce(c.hw_correct, 0), 'hollywood_total', coalesce(c.hw_total, 0),
           'bollywood_correct', coalesce(c.bw_correct, 0), 'bollywood_total', coalesce(c.bw_total, 0),
           'incorrect', coalesce(c.incorrect, 0), 'unanswered', coalesce(c.unanswered, 0))
           order by lb.rank, lb.display_name), '[]'::jsonb)
    into v_players
    from private.leaderboard(g.id) lb
    left join cat c on c.pid = lb.participant_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'position', q.position, 'movie_title', q.movie_title, 'industry', q.industry,
           'meme_format', q.meme_format, 'explanation', q.explanation,
           'answered', st.answered, 'correct', st.correct,
           'players', st.players,
           'correct_rate', case when st.players > 0 then round(100.0 * st.correct / st.players, 1) else 0 end)
           order by q.position), '[]'::jsonb)
    into v_questions
    from public.rounds r
    join public.game_questions q on q.id = r.game_question_id
    cross join lateral (
      select count(sub.id) as answered,
             count(*) filter (where sub.is_correct) as correct,
             count(*) as players
      from public.participants p
      left join public.submissions sub on sub.round_id = r.id and sub.participant_id = p.id
      where p.game_id = g.id and p.status = 'active') st
   where r.game_id = g.id and r.scored_at is not null;

  if v_pid is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
             'position', q.position, 'movie_title', q.movie_title, 'industry', q.industry,
             'answer', sub.raw_answer, 'is_correct', coalesce(sub.is_correct, false),
             'answered', sub.id is not null,
             'points', coalesce(sub.awarded_points, 0)
                       + coalesce((select sum(delta) from public.score_ledger l
                                   where l.round_id = r.id and l.participant_id = v_pid
                                     and l.kind = 'explanation_bonus'), 0),
             'hint_used', exists (select 1 from public.hint_uses h where h.round_id = r.id and h.participant_id = v_pid),
             'response_ms', sub.response_ms) order by q.position), '[]'::jsonb)
      into v_mine
      from public.rounds r
      join public.game_questions q on q.id = r.game_question_id
      left join public.submissions sub on sub.round_id = r.id and sub.participant_id = v_pid
     where r.game_id = g.id and r.scored_at is not null;
  end if;

  if v_is_host then
    select coalesce(jsonb_agg(jsonb_build_object(
             'participant_id', p.id, 'position', q.position,
             'result', case when sub.id is null then 'unanswered' when sub.is_correct then 'correct' else 'incorrect' end,
             'answer', sub.raw_answer,
             'points', coalesce(sub.awarded_points, 0),
             'hint_used', exists (select 1 from public.hint_uses h where h.round_id = r.id and h.participant_id = p.id))
             order by p.joined_at, q.position), '[]'::jsonb)
      into v_matrix
      from public.rounds r
      join public.game_questions q on q.id = r.game_question_id
      cross join public.participants p
      left join public.submissions sub on sub.round_id = r.id and sub.participant_id = p.id
     where r.game_id = g.id and r.scored_at is not null and p.game_id = g.id and p.status = 'active';
  end if;

  return jsonb_build_object(
    'game', jsonb_build_object(
      'id', g.id, 'title', g.title, 'status', g.status, 'started_at', g.started_at, 'ended_at', g.ended_at,
      'end_reason', g.end_reason, 'question_count', g.question_count,
      'scored_count', (select count(*) from public.rounds r where r.game_id = g.id and r.scored_at is not null)),
    'role', case when v_is_host then 'host' else 'player' end,
    'me', v_pid,
    'players', v_players,
    'questions', v_questions,
    'hardest', (select coalesce(jsonb_agg(x order by (x ->> 'correct_rate')::numeric, (x ->> 'position')::int), '[]'::jsonb)
                from (select x from jsonb_array_elements(v_questions) x
                      order by (x ->> 'correct_rate')::numeric, (x ->> 'position')::int limit 5) t),
    'my_questions', v_mine,
    'matrix', v_matrix);
end;
$$;

-- ===========================================================================
-- Players
-- ===========================================================================
create or replace function private.join_failed(p_uid uuid, p_error text)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  if p_error = 'room_not_found' and not private.hit_rate_limit('joinfail:' || p_uid, 12, 600) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  return jsonb_build_object('ok', false, 'error', p_error);
end;
$$;

create or replace function private.find_room(p_code text)
returns public.games
language sql
stable
set search_path = ''
as $$
  select * from public.games
   where room_code = private.normalize_room_code(p_code)
     and status not in ('completed', 'cancelled')
   limit 1;
$$;

create or replace function public.lookup_room(p_room_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_uid();
  g public.games;
  v_count int;
  v_mine uuid;
begin
  if not private.hit_rate_limit('lookup:' || v_uid, 30, 600)
     or (select count from private.rate_limits
          where key = 'joinfail:' || v_uid
            and window_start = to_timestamp(floor(extract(epoch from clock_timestamp()) / 600) * 600)) >= 12 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  g := private.find_room(p_room_code);
  if g.id is null or g.status = 'draft' then
    return private.join_failed(v_uid, 'room_not_found');
  end if;
  select id into v_mine from public.participants where game_id = g.id and user_id = v_uid and status = 'active';
  select count(*) into v_count from public.participants where game_id = g.id and status = 'active';
  return jsonb_build_object(
    'ok', true,
    'game_id', case when v_mine is not null then g.id end,
    'already_joined', v_mine is not null,
    'title', g.title,
    'status', g.status,
    'player_count', v_count,
    'accepting', g.status = 'lobby' or (g.status in ('in_progress', 'paused') and private.setting_bool(g.settings, '{late_join}')),
    'full', v_count >= private.setting_int(g.settings, '{max_players}'));
end;
$$;

create or replace function public.join_game(p_room_code text, p_display_name text, p_accept_rules boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_uid();
  v_ip text := private.client_ip();
  g public.games;
  p public.participants;
  v_name text := private.clean_display_name(p_display_name);
  v_key text;
  v_count int;
  v_pid uuid;
begin
  if not private.hit_rate_limit('join:u:' || v_uid, 20, 600)
     or not private.hit_rate_limit('join:ip:' || v_ip, 400, 600)
     or coalesce((select count from private.rate_limits
                   where key = 'joinfail:' || v_uid
                     and window_start = to_timestamp(floor(extract(epoch from clock_timestamp()) / 600) * 600)), 0) >= 12 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;

  g := private.find_room(p_room_code);
  if g.id is null then
    return private.join_failed(v_uid, 'room_not_found');
  end if;
  select * into g from public.games where id = g.id for no key update;

  -- Reconnect: same anonymous session, same participant, points preserved.
  select * into p from public.participants where game_id = g.id and user_id = v_uid;
  if found then
    if p.status = 'removed' then
      return jsonb_build_object('ok', false, 'error', 'removed_from_game');
    end if;
    update public.participants set last_seen_at = clock_timestamp() where id = p.id;
    return jsonb_build_object('ok', true, 'game_id', g.id, 'participant_id', p.id,
                              'display_name', p.display_name, 'reconnected', true);
  end if;

  if g.host_id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'host_cannot_join');
  end if;
  if g.status = 'draft' then
    return private.join_failed(v_uid, 'room_not_found');
  end if;
  if g.status in ('in_progress', 'paused') and not private.setting_bool(g.settings, '{late_join}') then
    return jsonb_build_object('ok', false, 'error', 'game_already_started');
  end if;
  if not coalesce(p_accept_rules, false) then
    return jsonb_build_object('ok', false, 'error', 'rules_not_accepted');
  end if;
  if not private.display_name_valid(v_name) then
    return jsonb_build_object('ok', false, 'error', 'invalid_name');
  end if;
  v_key := lower(v_name);
  select count(*) into v_count from public.participants where game_id = g.id and status = 'active';
  if v_count >= private.setting_int(g.settings, '{max_players}') then
    return jsonb_build_object('ok', false, 'error', 'room_full');
  end if;
  if exists (select 1 from public.participants where game_id = g.id and display_name_key = v_key and status = 'active') then
    return jsonb_build_object('ok', false, 'error', 'name_taken');
  end if;
  begin
    insert into public.participants (game_id, user_id, display_name, display_name_key, rules_accepted_at)
    values (g.id, v_uid, v_name, v_key, clock_timestamp())
    returning id into v_pid;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'name_taken');
  end;
  perform private.emit(g.id, 'player_joined', jsonb_build_object('name', v_name));
  return jsonb_build_object('ok', true, 'game_id', g.id, 'participant_id', v_pid,
                            'display_name', v_name, 'reconnected', false);
end;
$$;

create or replace function public.submit_answer(p_round_id uuid, p_answer text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_uid();
  r public.rounds;
  gq public.game_questions;
  p public.participants;
  v_settings jsonb;
  v_now timestamptz;
  v_answer text := btrim(coalesce(p_answer, ''));
  v_match text;
  v_response int;
  v_existing public.submissions;
  v_id uuid;
  v_count int;
  v_allow_change boolean;
begin
  select * into r from public.rounds where id = p_round_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'round_not_found');
  end if;
  select * into p from public.participants where game_id = r.game_id and user_id = v_uid;
  if not found or p.status <> 'active' then
    return jsonb_build_object('ok', false, 'error', 'not_a_participant');
  end if;
  if not private.hit_rate_limit('submit:' || p.id, 40, 60) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if char_length(v_answer) not between 1 and 120 or private.answer_key(v_answer) = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid_answer');
  end if;

  -- Share lock: concurrent submissions proceed in parallel, but closing the
  -- round (NO KEY UPDATE) waits for them, and they wait for a close in flight.
  select * into r from public.rounds where id = p_round_id for share;
  v_now := clock_timestamp();
  if r.status = 'paused' then
    return jsonb_build_object('ok', false, 'error', 'round_paused');
  end if;
  if r.status <> 'open' or v_now >= r.ends_at then
    return jsonb_build_object('ok', false, 'error', 'round_closed');
  end if;

  select settings into v_settings from public.games where id = r.game_id;
  v_allow_change := private.setting_bool(v_settings, '{allow_answer_change}');
  select * into gq from public.game_questions where id = r.game_question_id;
  v_match := private.match_answer(v_answer, gq.movie_title, gq.accepted_answers);
  v_response := greatest(0, r.duration_ms - floor(extract(epoch from (r.ends_at - v_now)) * 1000)::int);

  insert into public.submissions (game_id, round_id, participant_id, raw_answer, normalized_answer, is_correct,
                                  matched_variant, first_submitted_at, submitted_at, response_ms)
  values (r.game_id, r.id, p.id, v_answer, private.normalize_answer(v_answer), v_match is not null,
          v_match, v_now, v_now, v_response)
  on conflict (round_id, participant_id) do nothing
  returning id into v_id;

  if v_id is null then
    if not v_allow_change then
      return jsonb_build_object('ok', false, 'error', 'already_submitted');
    end if;
    select * into v_existing from public.submissions where round_id = r.id and participant_id = p.id for update;
    if v_existing.revision >= 20 then
      return jsonb_build_object('ok', false, 'error', 'too_many_changes');
    end if;
    update public.submissions
       set raw_answer = v_answer, normalized_answer = private.normalize_answer(v_answer),
           is_correct = v_match is not null, matched_variant = v_match,
           submitted_at = v_now, response_ms = v_response, revision = revision + 1
     where id = v_existing.id
    returning id into v_id;
  else
    select count(*) into v_count from public.submissions where round_id = r.id;
    perform private.emit(r.game_id, 'submission_received', jsonb_build_object('count', v_count));
  end if;

  return jsonb_build_object(
    'ok', true,
    'submitted_at', v_now,
    'revision', (select revision from public.submissions where id = v_id),
    'locked', not v_allow_change);
end;
$$;

create or replace function public.use_hint(p_round_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_uid();
  r public.rounds;
  gq public.game_questions;
  p public.participants;
  v_settings jsonb;
begin
  select * into r from public.rounds where id = p_round_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'round_not_found'); end if;
  select * into p from public.participants where game_id = r.game_id and user_id = v_uid and status = 'active';
  if not found then return jsonb_build_object('ok', false, 'error', 'not_a_participant'); end if;
  select settings into v_settings from public.games where id = r.game_id;
  if not private.setting_bool(v_settings, '{hints_enabled}') then
    return jsonb_build_object('ok', false, 'error', 'hints_disabled');
  end if;
  if r.status <> 'open' or clock_timestamp() >= r.ends_at then
    return jsonb_build_object('ok', false, 'error', 'round_closed');
  end if;
  if not private.setting_bool(v_settings, '{allow_answer_change}')
     and exists (select 1 from public.submissions where round_id = r.id and participant_id = p.id) then
    return jsonb_build_object('ok', false, 'error', 'already_submitted');
  end if;
  select * into gq from public.game_questions where id = r.game_question_id;
  if coalesce(btrim(gq.hint), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'no_hint');
  end if;
  insert into public.hint_uses (round_id, participant_id, game_id) values (r.id, p.id, r.game_id)
  on conflict do nothing;
  return jsonb_build_object('ok', true, 'hint', gq.hint);
end;
$$;

create or replace function public.log_client_event(p_game_id uuid, p_kind text, p_detail jsonb default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_uid();
begin
  if p_kind not in ('image_load_failed', 'realtime_error', 'client_error', 'reconnected')
     or char_length(coalesce(p_detail, '{}'::jsonb)::text) > 2000
     or not private.hit_rate_limit('diag:' || v_uid, 30, 600) then
    return;
  end if;
  insert into private.client_diagnostics (game_id, user_id, kind, detail)
  values (p_game_id, v_uid, p_kind, coalesce(p_detail, '{}'::jsonb));
end;
$$;
