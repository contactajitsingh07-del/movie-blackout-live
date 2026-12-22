alter table public.games
  add column game_type text not null default 'movie-blackout'
    check (game_type in ('movie-blackout', 'emoji-guess'));

-- The optional final argument preserves existing Movie Blackout calls.
drop function public.host_create_game(text, text, jsonb, uuid[]);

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
  v_emoji boolean := p_game_type = 'emoji-guess';
  v_settings jsonb := private.default_settings();
  v_game uuid;
  v_pos int := 0;
  q record;
  v_attempt int := 0;
begin
  if not private.hit_rate_limit('create:' || v_uid, 40, 3600) then
    perform private.raise_err('rate_limited');
  end if;
  if p_game_type is null or p_game_type not in ('movie-blackout', 'emoji-guess') then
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
        and (industry = 'Emoji') = v_emoji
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
        and (b.industry = 'Emoji') = v_emoji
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

revoke execute on function public.host_create_game(text, text, jsonb, uuid[], text) from public, anon;
grant execute on function public.host_create_game(text, text, jsonb, uuid[], text) to authenticated;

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
    'game_type', g.game_type,
    'status', g.status,
    'player_count', v_count,
    'accepting', g.status = 'lobby' or (g.status in ('in_progress', 'paused') and private.setting_bool(g.settings, '{late_join}')),
    'full', v_count >= private.setting_int(g.settings, '{max_players}'));
end;
$$;

-- The labels describe each individual symbol for screen readers.
insert into public.question_bank (
  slug, default_order, movie_title, industry, difficulty, meme_format, clues,
  hint, accepted_answers, explanation
)
select 'emoji-' || lpad(position::text, 2, '0'), position, answer, 'Emoji', difficulty::public.difficulty,
       'Emoji combination',
       jsonb_build_array(jsonb_build_object('text', emoji_a, 'label', label_a),
                         jsonb_build_object('text', emoji_b, 'label', label_b)),
       hint, aliases, explanation
from (values
  (1, 'Sunglasses', 'Easy', '☀️', 'Sun', '👓', 'Glasses', 'You wear these on a bright day.', array['Sunglass'], 'Sun + glasses = sunglasses.'),
  (2, 'Starfish', 'Easy', '⭐', 'Star', '🐟', 'Fish', 'Look in a tide pool.', array['Sea star'], 'Star + fish = starfish.'),
  (3, 'Snowman', 'Easy', '❄️', 'Snowflake', '👨', 'Man', 'A carrot often supplies the nose.', array[]::text[], 'Snow + man = snowman.'),
  (4, 'Cupcake', 'Easy', '☕', 'Cup', '🍰', 'Cake', 'A little dessert baked in its own paper liner.', array['Cupcakes'], 'Cup + cake = cupcake.'),
  (5, 'Toothbrush', 'Easy', '🦷', 'Tooth', '🖌️', 'Brush', 'It should visit your mouth twice a day.', array[]::text[], 'Tooth + brush = toothbrush.'),
  (6, 'Watermelon', 'Easy', '💧', 'Water droplet', '🍈', 'Melon', 'Green outside and usually red inside.', array[]::text[], 'Water + melon = watermelon.'),
  (7, 'Pancake', 'Easy', '🍳', 'Frying pan', '🍰', 'Cake', 'Breakfast that often gets a pour of maple syrup.', array['Pancakes'], 'Pan + cake = pancake.'),
  (8, 'Honeybee', 'Easy', '🍯', 'Honey pot', '🐝', 'Bee', 'A busy worker in a hive.', array[]::text[], 'Honey + bee = honeybee.'),
  (9, 'Popcorn', 'Medium', '💥', 'Burst', '🌽', 'Corn', 'A snack you can hear being made.', array[]::text[], 'Pop + corn = popcorn.'),
  (10, 'Rainbow', 'Medium', '🌧️', 'Rain cloud', '🎀', 'Ribbon bow', 'Look for an arc of colors after a shower.', array[]::text[], 'Rain + bow = rainbow.'),
  (11, 'Firefly', 'Medium', '🔥', 'Fire', '🪰', 'Fly', 'A tiny light in a summer garden.', array['Lightning bug'], 'Fire + fly = firefly.'),
  (12, 'Butterfly', 'Medium', '🧈', 'Butter', '🪰', 'Fly', 'It used to be a caterpillar.', array[]::text[], 'Butter + fly = butterfly.'),
  (13, 'Moonlight', 'Medium', '🌙', 'Crescent moon', '💡', 'Light bulb', 'A glow that can guide a nighttime walk.', array[]::text[], 'Moon + light = moonlight.'),
  (14, 'Bookworm', 'Medium', '📖', 'Open book', '🪱', 'Worm', 'Someone who is always reading.', array[]::text[], 'Book + worm = bookworm.'),
  (15, 'Keyboard', 'Medium', '🔑', 'Key', '📋', 'Clipboard', 'You might use one to enter this answer.', array[]::text[], 'Key + board = keyboard.'),
  (16, 'Night owl', 'Medium', '🌙', 'Crescent moon', '🦉', 'Owl', 'Someone who likes to stay up late.', array[]::text[], 'The moon stands for night. Night + owl = night owl.'),
  (17, 'Brain freeze', 'Hard', '🧠', 'Brain', '🧊', 'Ice cube', 'Ice cream eaten too quickly can cause it.', array['Ice cream headache'], 'The ice represents freezing. Brain + freeze = brain freeze.'),
  (18, 'Couch potato', 'Hard', '🛋️', 'Couch', '🥔', 'Potato', 'Someone who spends a lot of time lounging and watching TV.', array[]::text[], 'Couch + potato = couch potato.'),
  (19, 'Cold feet', 'Hard', '🧊', 'Ice cube', '🦶', 'Foot', 'You might get these just before a big commitment.', array['Get cold feet', 'Getting cold feet'], 'The ice stands for cold and the foot represents feet.'),
  (20, 'Time flies', 'Hard', '⏰', 'Alarm clock', '🪰', 'Fly', 'Something people say when an afternoon feels especially short.', array['Time flies when you are having fun', 'Time flies when you’re having fun'], 'The clock stands for time and the insect stands for flies.')
) as questions(position, answer, difficulty, emoji_a, label_a, emoji_b, label_b, hint, aliases, explanation)
on conflict (slug) do nothing;
