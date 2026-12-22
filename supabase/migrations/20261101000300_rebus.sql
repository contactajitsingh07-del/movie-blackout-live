-- Keep saved sessions and frozen question snapshots on the existing game engine.
alter type public.industry rename value 'Emoji' to 'Rebus';

alter table public.games drop constraint games_game_type_check;
update public.games set game_type = 'rebus' where game_type = 'emoji-guess';
alter table public.games add constraint games_game_type_check
  check (game_type in ('movie-blackout', 'rebus'));

-- Existing snapshots keep their original questions. New drafts use the published rebus pack.
update public.question_bank set status = 'draft'
where owner_id is null and industry = 'Rebus';

create or replace function private.image_config_valid(src public.image_source, path text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case src
    when 'none' then path is null
    when 'asset' then path ~ '^/assets/(memes|rebus)/[a-z0-9-]{1,60}\.(webp|avif|png|jpg)$'
    when 'storage' then path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|png|jpg)$'
  end;
$$;

create or replace function public.host_create_game(
  p_title text,
  p_description text default null,
  p_settings jsonb default null,
  p_question_ids uuid[] default null,
  p_game_type text default 'movie-blackout')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_host_user();
  v_rebus boolean := p_game_type = 'rebus';
  v_settings jsonb := private.default_settings();
  v_game uuid;
  v_pos int := 0;
  q record;
  v_attempt int := 0;
begin
  if not private.hit_rate_limit('create:' || v_uid, 40, 3600) then
    perform private.raise_err('rate_limited');
  end if;
  if p_game_type is null or p_game_type not in ('movie-blackout', 'rebus') then
    perform private.raise_err('invalid_game_type');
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
      insert into public.games (room_code, host_id, title, description, settings, game_type)
      values (private.generate_room_code(), v_uid, btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''), v_settings, p_game_type)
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
        and (industry = 'Rebus') = v_rebus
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
      where ((b.owner_id is null and b.status = 'published') or b.owner_id = v_uid)
        and (b.industry = 'Rebus') = v_rebus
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
