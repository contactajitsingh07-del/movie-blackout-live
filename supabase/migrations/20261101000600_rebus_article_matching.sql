-- Rebus phrases may omit or swap English articles. Keep the other words in order.
create or replace function private.rebus_phrase_key(raw text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(regexp_replace(
    regexp_replace(private.normalize_answer(raw), '\m(a|an|the)\M', '', 'g'),
    ' +', ' ', 'g'));
$$;

create or replace function private.match_rebus_answer(answer text, title text, aliases text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(private.match_answer(answer, title, aliases), (
    select variant
    from unnest(array[title] || coalesce(aliases, '{}')) with ordinality as variants(variant, position)
    where private.rebus_phrase_key(answer) <> ''
      and private.rebus_phrase_key(answer) = private.rebus_phrase_key(variant)
    order by position
    limit 1
  ));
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
  if gq.industry = 'Rebus' then
    v_match := private.match_rebus_answer(v_answer, gq.movie_title, gq.accepted_answers);
  else
    v_match := private.match_answer(v_answer, gq.movie_title, gq.accepted_answers);
  end if;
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
