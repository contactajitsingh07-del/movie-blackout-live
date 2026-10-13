-- Movie Blackout Live — Row Level Security, grants, realtime and storage.
--
-- Model:
--   * Players never read game tables directly. Everything they see comes
--     from get_game_state()/get_results(), which return answer-free payloads.
--   * Hosts may read and edit their own games and draft questions directly;
--     triggers freeze question content once a game starts.
--   * game_events is the only table players can read (for Realtime), and its
--     rows carry no private data.

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere in public
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.question_bank enable row level security;
alter table public.games enable row level security;
alter table public.game_questions enable row level security;
alter table public.participants enable row level security;
alter table public.rounds enable row level security;
alter table public.submissions enable row level security;
alter table public.hint_uses enable row level security;
alter table public.score_ledger enable row level security;
alter table public.audit_log enable row level security;
alter table public.game_events enable row level security;

-- ---------------------------------------------------------------------------
-- Grants: start from nothing, add back the minimum.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all tables in schema private from anon, authenticated, public;

grant select, update (display_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.question_bank to authenticated;
grant select, delete on public.games to authenticated;
grant update (title, description, settings) on public.games to authenticated;
grant select, insert, update, delete on public.game_questions to authenticated;
grant select on public.audit_log to authenticated;
grant select on public.game_events to authenticated;

-- Check constraints and column defaults evaluate as the calling role, so the
-- pure validators must be executable (they read nothing).
grant usage on schema private to anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.clues_valid(jsonb) to authenticated;
grant execute on function private.image_config_valid(public.image_source, text) to authenticated;
grant execute on function private.settings_valid(jsonb) to authenticated;
grant execute on function private.default_settings() to authenticated;
grant execute on function private.touch_updated_at() to authenticated;

-- RPCs: authenticated (including anonymous player sessions) only.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.host_bootstrap(text) to authenticated;
grant execute on function public.host_create_game(text, text, jsonb, uuid[]) to authenticated;
grant execute on function public.host_add_bank_questions(uuid, uuid[]) to authenticated;
grant execute on function public.host_reorder_questions(uuid, uuid[]) to authenticated;
grant execute on function public.host_duplicate_question(uuid) to authenticated;
grant execute on function public.host_delete_question(uuid) to authenticated;
grant execute on function public.host_save_question_to_bank(uuid) to authenticated;
grant execute on function public.host_validate_game(uuid) to authenticated;
grant execute on function public.host_open_lobby(uuid) to authenticated;
grant execute on function public.host_remove_participant(uuid, uuid) to authenticated;
grant execute on function public.host_start_game(uuid) to authenticated;
grant execute on function public.host_pause_round(uuid) to authenticated;
grant execute on function public.host_resume_round(uuid) to authenticated;
grant execute on function public.host_close_round(uuid) to authenticated;
grant execute on function public.host_reveal_round(uuid) to authenticated;
grant execute on function public.host_advance(uuid, int) to authenticated;
grant execute on function public.host_end_game(uuid) to authenticated;
grant execute on function public.host_award_explanation_bonus(uuid, uuid, uuid) to authenticated;
grant execute on function public.host_adjust_score(uuid, uuid, int, text) to authenticated;
grant execute on function public.get_game_state(uuid) to authenticated;
grant execute on function public.get_host_state(uuid) to authenticated;
grant execute on function public.get_results(uuid) to authenticated;
grant execute on function public.lookup_room(text) to authenticated;
grant execute on function public.join_game(text, text, boolean) to authenticated;
grant execute on function public.submit_answer(uuid, text) to authenticated;
grant execute on function public.use_hint(uuid) to authenticated;
grant execute on function public.log_client_event(uuid, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
-- Hosts are non-anonymous users. auth.jwt() is used inline so policies need
-- no access to private helpers.
create policy profiles_self_select on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_self_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy question_bank_read on public.question_bank
  for select to authenticated
  using (
    coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and ((owner_id is null and status = 'published') or owner_id = auth.uid()));
create policy question_bank_insert on public.question_bank
  for insert to authenticated
  with check (coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false and owner_id = auth.uid());
create policy question_bank_update on public.question_bank
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
create policy question_bank_delete on public.question_bank
  for delete to authenticated using (owner_id = auth.uid());

create policy games_host_select on public.games
  for select to authenticated using (host_id = auth.uid());
create policy games_host_update on public.games
  for update to authenticated
  using (host_id = auth.uid() and status in ('draft', 'lobby'))
  with check (host_id = auth.uid());
create policy games_host_delete on public.games
  for delete to authenticated
  using (host_id = auth.uid() and status in ('draft', 'lobby', 'completed', 'cancelled'));

create policy game_questions_host_all on public.game_questions
  for all to authenticated
  using (exists (select 1 from public.games g where g.id = game_id and g.host_id = auth.uid()))
  with check (exists (select 1 from public.games g where g.id = game_id and g.host_id = auth.uid()));

create policy audit_log_host_select on public.audit_log
  for select to authenticated
  using (exists (select 1 from public.games g where g.id = game_id and g.host_id = auth.uid()));

create policy game_events_member_select on public.game_events
  for select to authenticated
  using (
    exists (select 1 from public.games g where g.id = game_id and g.host_id = auth.uid())
    or exists (select 1 from public.participants p
               where p.game_id = game_events.game_id and p.user_id = auth.uid() and p.status = 'active'));

-- participants, rounds, submissions, hint_uses and score_ledger have RLS
-- enabled and no policies: no direct client access at all.

-- The participants lookup inside the game_events policy runs as the caller,
-- so give it a narrowly scoped select policy on the caller's own rows only.
grant select (id, game_id, user_id, status) on public.participants to authenticated;
create policy participants_self_select on public.participants
  for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Realtime (Supabase only): broadcast inserts on game_events.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.game_events;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage (Supabase only): public-read bucket for uploaded meme images.
-- There are deliberately no insert/update policies for clients — uploads go
-- through the server-side /api/upload-image endpoint, which verifies the host,
-- sniffs the real file type and dimensions, then writes with the service role.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('meme-images', 'meme-images', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
    on conflict (id) do update
      set public = excluded.public,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Optional nightly retention job (requires the pg_cron extension).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('movie-blackout-retention', '17 3 * * *', 'select private.purge_expired()');
  end if;
exception when others then
  raise notice 'Skipping retention schedule: %', sqlerrm;
end;
$$;
