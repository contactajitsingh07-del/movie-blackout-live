-- Share only the requesting Rebus player's own verdict before the reveal.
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
  v_state jsonb;
  v_correct boolean;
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
  v_state := private.build_state(g.id, p.id, 'player');
  if g.game_type = 'rebus' and v_state #>> '{round,my_submission,revision}' is not null then
    -- Match the value to the snapshot so a concurrent revision cannot change this verdict.
    select s.is_correct into v_correct
      from public.submissions s
     where s.participant_id = p.id
       and s.round_id = (v_state #>> '{round,id}')::uuid
       and s.revision = (v_state #>> '{round,my_submission,revision}')::int;
    if found then
      v_state := jsonb_set(v_state, '{round,my_submission,is_correct}', to_jsonb(v_correct));
    end if;
  end if;
  return v_state;
end;
$$;
