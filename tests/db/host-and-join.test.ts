import { afterAll, describe, expect, it } from 'vitest';
import { asUser, closeDb, createUser, expectRpcError, rpc, setupGame, sql } from './harness';

afterAll(closeDb);

describe('game creation & host authorization', () => {
  it('creates a draft with the 20 seeded questions in deck order, categorized correctly', async () => {
    const host = await createUser(false);
    const gameId = await rpc<string>(host, 'host_create_game', { p_title: 'Friday Blackout' });
    const qs = await sql<{ position: number; movie_title: string; industry: string; difficulty: string; image_path: string }>(
      `select position, movie_title, industry, difficulty, image_path from public.game_questions where game_id = $1 order by position`,
      [gameId],
    );
    expect(qs).toHaveLength(20);
    expect(qs[0]).toMatchObject({ position: 1, movie_title: 'The Matrix', industry: 'Hollywood', image_path: '/assets/memes/case-01.webp' });
    expect(qs[2]).toMatchObject({ movie_title: 'Lagaan', industry: 'Bollywood' });
    expect(qs.filter((q) => q.industry === 'Hollywood')).toHaveLength(10);
    expect(qs.filter((q) => q.industry === 'Bollywood')).toHaveLength(10);
    expect(new Set(qs.map((q) => q.difficulty))).toEqual(new Set(['Hard']));
    const [g] = await sql(`select status, room_code, settings from public.games where id = $1`, [gameId]);
    expect(g!.status).toBe('draft');
    expect(g!.room_code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    expect(g!.settings.default_timer_seconds).toBe(45);
    expect(g!.settings.max_players).toBeGreaterThanOrEqual(30);
  });

  it('merges partial settings and rejects invalid ones', async () => {
    const host = await createUser(false);
    const id = await rpc<string>(host, 'host_create_game', {
      p_title: 'Custom',
      p_settings: JSON.stringify({ default_timer_seconds: 30, scoring: { speed_bonus_enabled: true } }),
    });
    const [g] = await sql(`select settings from public.games where id = $1`, [id]);
    expect(g!.settings.default_timer_seconds).toBe(30);
    expect(g!.settings.scoring).toMatchObject({ speed_bonus_enabled: true, hint_penalty_percent: 40 });
    await expectRpcError(
      rpc(host, 'host_create_game', { p_title: 'Bad', p_settings: JSON.stringify({ default_timer_seconds: 2 }) }),
      'invalid_settings',
    );
  });

  it('refuses host actions from anonymous players and from other hosts', async () => {
    const { gameId } = await setupGame();
    const anon = await createUser(true);
    const otherHost = await createUser(false);
    await expectRpcError(rpc(anon, 'host_create_game', { p_title: 'x' }), 'host_login_required');
    await expectRpcError(rpc(anon, 'host_start_game', { p_game_id: gameId }), 'host_login_required');
    await expectRpcError(rpc(otherHost, 'host_start_game', { p_game_id: gameId }), 'game_not_found');
    await expectRpcError(rpc(otherHost, 'get_host_state', { p_game_id: gameId }), 'game_not_found');
    await expectRpcError(rpc(otherHost, 'get_game_state', { p_game_id: gameId }), 'game_not_found');
  });

  it('keeps answer keys out of reach of players via RLS', async () => {
    const { players, gameId } = await setupGame({ players: 1 });
    const p = players[0]!;
    const counts = await asUser(p, async (c) => ({
      bank: (await c.query('select count(*)::int as n from public.question_bank')).rows[0].n,
      gq: (await c.query('select count(*)::int as n from public.game_questions')).rows[0].n,
      games: (await c.query('select count(*)::int as n from public.games')).rows[0].n,
      events: (await c.query('select count(*)::int as n from public.game_events where game_id = $1', [gameId])).rows[0].n,
    }));
    expect(counts).toMatchObject({ bank: 0, gq: 0, games: 0 });
    expect(counts.events).toBeGreaterThan(0);
    for (const table of ['submissions', 'rounds', 'score_ledger', 'hint_uses']) {
      await expect(asUser(p, (c) => c.query(`select * from public.${table}`))).rejects.toThrow(/permission denied/);
    }
    await expect(
      asUser(p, (c) => c.query(`insert into public.score_ledger (game_id, participant_id, kind, delta, reason, source) values ($1, $1, 'correction', 999, 'hack', 'host')`, [gameId])),
    ).rejects.toThrow(/permission denied/);
    // Private helpers are not callable by clients.
    await expect(asUser(p, (c) => c.query(`select private.score_round($1)`, [gameId]))).rejects.toThrow(/permission denied/);
  });

  it('lets hosts edit draft questions directly, then locks everything at start', async () => {
    const { host, gameId } = await setupGame({ players: 1 });
    const updated = await asUser(host, (c) =>
      c.query(`update public.game_questions set hint = 'new hint' where game_id = $1 and position = 1 returning id`, [gameId]),
    );
    expect(updated.rowCount).toBe(1);
    await rpc(host, 'host_start_game', { p_game_id: gameId });
    await expect(
      asUser(host, (c) => c.query(`update public.game_questions set movie_title = 'Changed' where game_id = $1`, [gameId])),
    ).rejects.toThrow(/game_locked/);
    await expect(
      asUser(host, (c) => c.query(`delete from public.game_questions where game_id = $1`, [gameId])),
    ).rejects.toThrow(/game_locked/);
    const settingsUpdate = await asUser(host, (c) =>
      c.query(`update public.games set settings = settings || '{"hints_enabled": false}' where id = $1`, [gameId]),
    );
    expect(settingsUpdate.rowCount).toBe(0); // RLS: only draft/lobby games are updatable
    await expectRpcError(rpc(host, 'host_reorder_questions', { p_game_id: gameId, p_ordered_ids: [] }), 'invalid_order');
  });

  it('reorders, duplicates and deletes questions while keeping positions contiguous', async () => {
    const { host, gameId } = await setupGame({ questionSlugs: ['H01', 'B01', 'H02'] });
    const ids = (await sql<{ id: string }>(`select id from public.game_questions where game_id = $1 order by position`, [gameId])).map((r) => r.id);
    await rpc(host, 'host_reorder_questions', { p_game_id: gameId, p_ordered_ids: [ids[2], ids[0], ids[1]] });
    let order = await sql<{ movie_title: string; position: number }>(`select movie_title, position from public.game_questions where game_id = $1 order by position`, [gameId]);
    expect(order.map((r) => r.movie_title)).toEqual(['The Devil Wears Prada', 'The Matrix', 'Lagaan']);
    const dup = await rpc<string>(host, 'host_duplicate_question', { p_question_id: ids[0] });
    order = await sql(`select id, movie_title, position from public.game_questions where game_id = $1 order by position`, [gameId]);
    expect(order.map((r) => r.position)).toEqual([1, 2, 3, 4]);
    expect(order[2]).toMatchObject({ id: dup, movie_title: 'The Matrix' });
    await rpc(host, 'host_delete_question', { p_question_id: ids[2] });
    order = await sql(`select movie_title, position from public.game_questions where game_id = $1 order by position`, [gameId]);
    expect(order.map((r) => [r.position, r.movie_title])).toEqual([[1, 'The Matrix'], [2, 'The Matrix'], [3, 'Lagaan']]);
  });

  it('validates question content with constraints', async () => {
    const { host, gameId } = await setupGame({ questionSlugs: ['H01'] });
    const bad = (patch: string) =>
      asUser(host, (c) => c.query(`update public.game_questions set ${patch} where game_id = $1`, [gameId]));
    await expect(bad(`clues = '[]'`)).rejects.toThrow(/clues_valid/);
    await expect(bad(`movie_title = '  '`)).rejects.toThrow(/check/);
    await expect(bad(`base_points = -5`)).rejects.toThrow(/check/);
    await expect(bad(`image_source = 'storage', image_path = 'http://169.254.169.254/latest'`)).rejects.toThrow(/image_valid/);
    await expect(bad(`industry = 'Tollywood'`)).rejects.toThrow(/invalid input value for enum/);
    await expect(bad(`image_source = 'none', image_path = null`)).resolves.toBeTruthy();
    await asUser(host, (c) => c.query(`update public.game_questions set movie_title = '!!!' where game_id = $1`, [gameId]));
    const v = await rpc(host, 'host_validate_game', { p_game_id: gameId });
    expect(v.issues).toEqual([expect.objectContaining({ position: 1, field: 'movie_title' })]);
    await expectRpcError(rpc(host, 'host_start_game', { p_game_id: gameId }), 'game_invalid');
  });
});

describe('joining', () => {
  it('requires an open lobby, accepted rules and a valid unique name (case-insensitive)', async () => {
    const host = await createUser(false);
    const gameId = await rpc<string>(host, 'host_create_game', { p_title: 'Join test' });
    const [{ room_code }] = await sql(`select room_code from public.games where id = $1`, [gameId]);
    const a = await createUser(true);
    const b = await createUser(true);
    const join = (u: typeof a, name: string, rules = true, code = room_code) =>
      rpc(u, 'join_game', { p_room_code: code, p_display_name: name, p_accept_rules: rules });

    expect(await join(a, 'Asha')).toMatchObject({ ok: false, error: 'room_not_found' }); // still a draft
    await rpc(host, 'host_open_lobby', { p_game_id: gameId });
    expect(await join(a, 'Asha', false)).toMatchObject({ ok: false, error: 'rules_not_accepted' });
    expect(await join(a, 'A')).toMatchObject({ ok: false, error: 'invalid_name' });
    expect(await join(a, '<script>')).toMatchObject({ ok: false, error: 'invalid_name' });
    const ok = await join(a, '  Asha   K  ', true, room_code.toLowerCase().replace(/(...)/, '$1-'));
    expect(ok).toMatchObject({ ok: true, display_name: 'Asha K', reconnected: false });
    expect(await join(b, 'asha k')).toMatchObject({ ok: false, error: 'name_taken' });
    expect(await join(b, 'Bharat')).toMatchObject({ ok: true });
    expect(await join(host, 'Host Player')).toMatchObject({ ok: false, error: 'host_cannot_join' });
  });

  it('reconnects the same session to the same participant, and blocks removed players', async () => {
    const { host, gameId, roomCode, players, participantIds } = await setupGame({ players: 2 });
    const again = await rpc(players[0]!, 'join_game', { p_room_code: roomCode, p_display_name: 'Whatever', p_accept_rules: true });
    expect(again).toMatchObject({ ok: true, participant_id: participantIds[0], reconnected: true, display_name: 'Player 1' });
    await rpc(host, 'host_remove_participant', { p_game_id: gameId, p_participant_id: participantIds[1] });
    const removed = await rpc(players[1]!, 'join_game', { p_room_code: roomCode, p_display_name: 'Player 2', p_accept_rules: true });
    expect(removed).toMatchObject({ ok: false, error: 'removed_from_game' });
    await expectRpcError(rpc(players[1]!, 'get_game_state', { p_game_id: gameId }), 'removed_from_game');
  });

  it('enforces max players and rejects late joins unless enabled', async () => {
    const { host, gameId, roomCode } = await setupGame({ players: 2, settings: { max_players: 2 } });
    const late = await createUser(true);
    expect(await rpc(late, 'join_game', { p_room_code: roomCode, p_display_name: 'Late', p_accept_rules: true })).toMatchObject({
      ok: false,
      error: 'room_full',
    });
    await rpc(host, 'host_start_game', { p_game_id: gameId });
    expect(await rpc(late, 'join_game', { p_room_code: roomCode, p_display_name: 'Late', p_accept_rules: true })).toMatchObject({
      ok: false,
      error: 'game_already_started',
    });

    const lj = await setupGame({ players: 1, settings: { late_join: true }, start: true });
    expect(await rpc(late, 'join_game', { p_room_code: lj.roomCode, p_display_name: 'Late', p_accept_rules: true })).toMatchObject({
      ok: true,
    });
  });

  it('rate-limits room-code guessing', async () => {
    const guesser = await createUser(true);
    const results: string[] = [];
    for (let i = 0; i < 16; i++) {
      const r = await rpc(guesser, 'join_game', { p_room_code: 'ZZZZZ' + 'ABCDEFGHJKMNPQRS'[i], p_display_name: 'Guesser', p_accept_rules: true });
      results.push(r.error);
    }
    expect(results.slice(0, 12).every((e) => e === 'room_not_found')).toBe(true);
    expect(results.at(-1)).toBe('rate_limited');
  });

  it('enforces the minimum player threshold before starting', async () => {
    const { host, gameId } = await setupGame({ players: 1, settings: { min_players: 3, max_players: 30 } });
    await expectRpcError(rpc(host, 'host_start_game', { p_game_id: gameId }), 'not_enough_players');
  });
});
