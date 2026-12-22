import { afterAll, describe, expect, it } from 'vitest';
import {
  answerFor,
  closeDb,
  currentRound,
  expectRpcError,
  expireRound,
  rpc,
  setupGame,
  sql,
} from './harness';

afterAll(closeDb);

const submit = (u: any, roundId: string, answer: string) => rpc(u, 'submit_answer', { p_round_id: roundId, p_answer: answer });
const state = (u: any, gameId: string) => rpc(u, 'get_game_state', { p_game_id: gameId });

describe('question screen payload', () => {
  it('never contains the answer, aliases, hint or explanation before the reveal', async () => {
    const s = await setupGame({ players: 1, start: true });
    const st = await state(s.players[0], s.gameId);
    const blob = JSON.stringify(st);
    const [q] = await sql(`select * from public.game_questions where game_id = $1 and position = 1`, [s.gameId]);
    expect(st.round.question).toMatchObject({ position: 1, industry: 'Hollywood', difficulty: 'Hard', meme_format: 'The Two-Button Meme', has_hint: true });
    expect(st.round.question.clues).toHaveLength(3);
    for (const secret of [q!.movie_title, q!.hint, q!.explanation, 'accepted_answers', 'movie_title']) {
      expect(blob).not.toContain(secret);
    }
    expect(st.round.reveal).toBeUndefined();
    expect(st.game.question_count).toBe(20);
    expect(new Date(st.round.ends_at).getTime() - new Date(st.round.started_at).getTime()).toBe(45_000);
  });

  it('loads only the 30 Rebus Puzzles questions and scores their answers through the same engine', async () => {
    const { gameId, players, roomCode } = await setupGame({ gameType: 'rebus', players: 2, start: true });
    const [first, second] = players;
    const [pack] = await sql(`select array_agg(image_path order by position) as images,
      bool_and(industry = 'Rebus') as rebus_only
      from public.game_questions where game_id = $1`, [gameId]);
    const order = [1, 26, 39, 24, 3, 43, 27, 33, 31, 32, 11, 41, 29, 45, 2, 37, 44, 13, 42, 35, 36, 38, 34, 23, 9, 4, 40, 14, 28, 8];
    expect(pack).toEqual({
      images: order.map((number) => `/assets/rebus/rebus-${String(number).padStart(2, '0')}${number <= 30 ? '-mono' : ''}.png`),
      rebus_only: true,
    });
    expect(await rpc(first, 'lookup_room', { p_room_code: roomCode })).toMatchObject({ game_type: 'rebus' });

    const before = await state(first, gameId);
    expect(before.round.question.image).toMatchObject({ source: 'asset', path: '/assets/rebus/rebus-01-mono.png' });
    expect(before.round.question.clues).toEqual([{ text: expect.stringContaining('THINK sits to the left of an empty square') }]);
    expect(before.round.reveal).toBeUndefined();
    expect(JSON.stringify(before)).not.toContain('Think out of the box');
    expect(await submit(first, before.round.id, 'in the box')).toMatchObject({ ok: true, revision: 1 });
    expect((await state(first, gameId)).round.my_submission).toMatchObject({ is_correct: false, revision: 1 });
    expect((await state(second, gameId)).round.my_submission).toBeNull();
    expect(await submit(first, before.round.id, 'THINK OUTSIDE THE BOX!')).toMatchObject({ ok: true, revision: 2 });
    const correct = await state(first, gameId);
    expect(correct.round.my_submission).toMatchObject({ is_correct: true, revision: 2 });
    expect(correct.round.reveal).toBeUndefined();
    expect(correct.round.my_result).toBeUndefined();
    expect(correct.me.total).toBe(0);
    expect(await rpc(second, 'use_hint', { p_round_id: before.round.id })).toMatchObject({ ok: true });
    expect(await submit(second, before.round.id, 'think out of box')).toMatchObject({ ok: true });

    await expireRound(before.round.id);
    const after = await state(first, gameId);
    expect(after.round.reveal.movie_title).toBe('Think out of the box');
    expect(after.leaderboard).toMatchObject([{ total: 100, rank: 1 }, { total: 60, rank: 2 }]);
  });
});

describe('submissions & scoring', () => {
  it('scores correct, alias, incorrect, hinted and missing answers once, then reveals', async () => {
    const s = await setupGame({ players: 5, start: true });
    const [p1, p2, p3, p4] = s.players;
    const r = await currentRound(s.gameId);
    expect(await submit(p1, r.id, 'the matrix')).toMatchObject({ ok: true, revision: 1, locked: false });
    expect(await submit(p2, r.id, 'Matrix')).toMatchObject({ ok: true });
    expect(await submit(p3, r.id, 'Inception')).toMatchObject({ ok: true });
    const hint = await rpc(p4, 'use_hint', { p_round_id: r.id });
    expect(hint).toMatchObject({ ok: true, hint: expect.stringContaining('colour') });
    expect(await submit(p4, r.id, 'THE MATRIX!')).toMatchObject({ ok: true });
    // p5 does not answer.

    // Waiting state: submission recorded, no correctness leaked.
    const mid = await state(p3, s.gameId);
    expect(mid.round.my_submission).toMatchObject({ answer: 'Inception', locked: false });
    expect(mid.round.my_submission).not.toHaveProperty('is_correct');
    expect(mid.round.my_result).toBeUndefined();

    await expireRound(r.id);
    const after = await state(p1, s.gameId); // first read after the deadline closes + scores
    expect(after.round.status).toBe('revealed');
    expect(after.round.reveal.movie_title).toBe('The Matrix');
    expect(after.round.my_result).toEqual({ answered: true, is_correct: true, points: 100 });
    expect((await state(p3, s.gameId)).round.my_result).toEqual({ answered: true, is_correct: false, points: 0 });
    expect((await state(p4, s.gameId)).round.my_result).toEqual({ answered: true, is_correct: true, points: 60 });
    expect((await state(s.players[4], s.gameId)).round.my_result).toEqual({ answered: false, is_correct: false, points: 0 });

    // Late submission rejected; scoring happened exactly once even after more reads.
    expect(await submit(p3, r.id, 'The Matrix')).toMatchObject({ ok: false, error: 'round_closed' });
    for (let i = 0; i < 3; i++) await state(s.players[i % 5], s.gameId);
    const ledger = await sql(`select participant_id, kind, delta from public.score_ledger where round_id = $1 order by delta desc`, [r.id]);
    expect(ledger.map((l) => l.delta)).toEqual([100, 100, 60]);

    const lb = after.leaderboard;
    expect(lb.map((x: any) => x.total)).toEqual([100, 100, 60, 0, 0]);
    expect(lb[0].rank).toBe(1);
    expect(lb[2]).toMatchObject({ rank: 3, hints_used: 1 });
    expect(lb[3].rank).toBe(4);
    expect(lb[4].rank).toBe(4); // shared rank for a full tie
  });

  it('lets players change answers before the deadline and scores only the final one', async () => {
    const s = await setupGame({ players: 1, start: true });
    const r = await currentRound(s.gameId);
    const p = s.players[0]!;
    await submit(p, r.id, 'Matrix');
    expect(await submit(p, r.id, 'Inception')).toMatchObject({ ok: true, revision: 2 });
    await expireRound(r.id);
    const st = await state(p, s.gameId);
    expect(st.round.my_result).toMatchObject({ is_correct: false, points: 0 });
  });

  it('locks the first answer when changes are disabled', async () => {
    const s = await setupGame({ players: 1, start: true, settings: { allow_answer_change: false } });
    const r = await currentRound(s.gameId);
    const p = s.players[0]!;
    expect(await submit(p, r.id, 'Wrong')).toMatchObject({ ok: true, locked: true });
    expect(await submit(p, r.id, 'The Matrix')).toMatchObject({ ok: false, error: 'already_submitted' });
    expect(await rpc(p, 'use_hint', { p_round_id: r.id })).toMatchObject({ ok: false, error: 'already_submitted' });
  });

  it('rejects empty/oversized answers, non-members and disabled hints', async () => {
    const s = await setupGame({ players: 1, start: true, settings: { hints_enabled: false } });
    const r = await currentRound(s.gameId);
    const outsider = (await setupGame({ players: 1 })).players[0]!;
    expect(await submit(s.players[0], r.id, '   ')).toMatchObject({ ok: false, error: 'invalid_answer' });
    expect(await submit(s.players[0], r.id, 'x'.repeat(121))).toMatchObject({ ok: false, error: 'invalid_answer' });
    expect(await submit(outsider, r.id, 'The Matrix')).toMatchObject({ ok: false, error: 'not_a_participant' });
    expect(await rpc(s.players[0], 'use_hint', { p_round_id: r.id })).toMatchObject({ ok: false, error: 'hints_disabled' });
    expect((await state(s.players[0], s.gameId)).round.question.has_hint).toBe(false);
  });

  it('applies the documented speed-bonus formula from server time only', async () => {
    const s = await setupGame({ players: 1, start: true, settings: { scoring: { speed_bonus_enabled: true, speed_bonus_max: 20 } } });
    const r = await currentRound(s.gameId);
    // Pretend the player answered with 75% of the time remaining.
    await sql(`update public.rounds set ends_at = clock_timestamp() + interval '33.75 seconds' where id = $1`, [r.id]);
    await submit(s.players[0], r.id, 'The Matrix');
    const [{ response_ms }] = await sql(`select response_ms from public.submissions where round_id = $1`, [r.id]);
    expect(response_ms).toBeGreaterThanOrEqual(11_250);
    expect(response_ms).toBeLessThan(11_600);
    await expireRound(r.id);
    await state(s.players[0], s.gameId);
    const ledger = await sql(`select kind, delta from public.score_ledger where round_id = $1 order by kind`, [r.id]);
    expect(ledger).toEqual([
      { kind: 'correct', delta: 100 },
      { kind: 'speed_bonus', delta: Math.floor((20 * (45_000 - response_ms)) / 45_000) },
    ]);
    expect(ledger[1]!.delta).toBe(14);
  });
});

describe('timer authority: pause, resume, deadline', () => {
  it('freezes the countdown while paused and continues from the remaining time', async () => {
    const s = await setupGame({ players: 1, start: true });
    const r = await currentRound(s.gameId);
    const paused = await rpc(s.host, 'host_pause_round', { p_game_id: s.gameId });
    expect(paused.remaining_ms).toBeGreaterThan(44_000);
    const st = await state(s.players[0], s.gameId);
    expect(st.game.status).toBe('paused');
    expect(st.round).toMatchObject({ status: 'paused', remaining_ms: paused.remaining_ms });
    expect(await submit(s.players[0], r.id, 'The Matrix')).toMatchObject({ ok: false, error: 'round_paused' });
    // Time passing while paused must not consume the timer.
    await new Promise((res) => setTimeout(res, 400));
    await expireRound(r.id, 10_000); // even a stale deadline is ignored while paused
    expect((await state(s.players[0], s.gameId)).round.status).toBe('paused');
    const resumed = await rpc(s.host, 'host_resume_round', { p_game_id: s.gameId });
    const remaining = new Date(resumed.ends_at).getTime() - Date.now();
    expect(Math.abs(remaining - paused.remaining_ms)).toBeLessThan(1_500);
    expect(await submit(s.players[0], r.id, 'The Matrix')).toMatchObject({ ok: true });
  });

  it('closes a real round at its deadline with no host involvement', async () => {
    const s = await setupGame({ players: 2, start: true, settings: { default_timer_seconds: 10 } });
    const r = await currentRound(s.gameId);
    await submit(s.players[0], r.id, 'The Matrix');
    let st = await state(s.players[1], s.gameId);
    expect(st.round.status).toBe('open');
    await new Promise((res) => setTimeout(res, 10_300));
    expect(await submit(s.players[1], r.id, 'The Matrix')).toMatchObject({ ok: false, error: 'round_closed' });
    st = await state(s.players[1], s.gameId);
    expect(st.round.status).toBe('revealed');
    expect(st.leaderboard[0]).toMatchObject({ display_name: 'Player 1', total: 100 });
  }, 20_000);
});

describe('host flow: reveal, advance, end', () => {
  it('supports manual reveal, refuses to advance an open round, and ends after the last question', async () => {
    const s = await setupGame({ players: 2, start: true, questionSlugs: ['H01', 'B01'], settings: { reveal_mode: 'manual' } });
    let r = await currentRound(s.gameId);
    await expectRpcError(rpc(s.host, 'host_advance', { p_game_id: s.gameId, p_expected_position: 1 }), 'round_open');
    await expectRpcError(rpc(s.host, 'host_reveal_round', { p_game_id: s.gameId }), 'round_open');
    await submit(s.players[0], r.id, 'The Matrix');
    expect(await rpc(s.host, 'host_close_round', { p_game_id: s.gameId })).toEqual({ closed: true });
    let st = await state(s.players[0], s.gameId);
    expect(st.round.status).toBe('closed');
    expect(st.round.reveal).toBeUndefined();
    expect(st.leaderboard[0].total).toBe(100); // scored at close, revealed later
    await rpc(s.host, 'host_reveal_round', { p_game_id: s.gameId });
    st = await state(s.players[0], s.gameId);
    expect(st.round.reveal.movie_title).toBe('The Matrix');

    expect(await rpc(s.host, 'host_advance', { p_game_id: s.gameId, p_expected_position: 1 })).toMatchObject({ advanced: true, position: 2 });
    r = await currentRound(s.gameId);
    expect(r.question_index).toBe(2);
    await submit(s.players[1], r.id, await answerFor(s.gameId, 2));
    await rpc(s.host, 'host_close_round', { p_game_id: s.gameId });
    const done = await rpc(s.host, 'host_advance', { p_game_id: s.gameId, p_expected_position: 2 });
    expect(done).toMatchObject({ advanced: true, completed: true });
    st = await state(s.players[0], s.gameId);
    expect(st.game.status).toBe('completed');
    expect(st.leaderboard_final).toBe(true);
  });

  it('auto-advances after the configured delay', async () => {
    const s = await setupGame({ players: 1, start: true, settings: { advance_mode: 'auto', auto_advance_delay_seconds: 3 } });
    const r = await currentRound(s.gameId);
    await expireRound(r.id);
    await state(s.players[0], s.gameId);
    await sql(`update public.rounds set revealed_at = clock_timestamp() - interval '4 seconds' where id = $1`, [r.id]);
    const st = await state(s.players[0], s.gameId);
    expect(st.round.position).toBe(2);
    expect(st.round.status).toBe('open');
  });

  it('ending early voids the open round and keeps only scored questions', async () => {
    const s = await setupGame({ players: 2, start: true });
    let r = await currentRound(s.gameId);
    await submit(s.players[0], r.id, 'The Matrix');
    await rpc(s.host, 'host_close_round', { p_game_id: s.gameId });
    await rpc(s.host, 'host_advance', { p_game_id: s.gameId, p_expected_position: 1 });
    r = await currentRound(s.gameId);
    await submit(s.players[1], r.id, 'The Devil Wears Prada'); // correct, but the round never closes
    expect(await rpc(s.host, 'host_end_game', { p_game_id: s.gameId })).toEqual({ status: 'completed' });
    const [round2] = await sql(`select status, scored_at from public.rounds where id = $1`, [r.id]);
    expect(round2).toMatchObject({ status: 'void', scored_at: null });
    const res = await rpc(s.players[0], 'get_results', { p_game_id: s.gameId });
    expect(res.game).toMatchObject({ scored_count: 1, end_reason: 'ended_by_host' });
    expect(res.players.map((p: any) => [p.display_name, p.total])).toEqual([['Player 1', 100], ['Player 2', 0]]);
    expect(await submit(s.players[1], r.id, 'x')).toMatchObject({ ok: false, error: 'round_closed' });
  });

  it('cancels a lobby that never started', async () => {
    const s = await setupGame({ players: 1 });
    expect(await rpc(s.host, 'host_end_game', { p_game_id: s.gameId })).toEqual({ status: 'cancelled' });
  });
});

describe('bonuses, corrections and audit', () => {
  it('awards the explanation bonus once, only for correct answers, and audits corrections', async () => {
    const s = await setupGame({ players: 2, start: true });
    const r = await currentRound(s.gameId);
    await submit(s.players[0], r.id, 'The Matrix');
    await submit(s.players[1], r.id, 'Tenet');
    await expectRpcError(
      rpc(s.host, 'host_award_explanation_bonus', { p_game_id: s.gameId, p_round_id: r.id, p_participant_id: s.participantIds[0] }),
      'round_open',
    );
    await rpc(s.host, 'host_close_round', { p_game_id: s.gameId });
    const award = () =>
      rpc(s.host, 'host_award_explanation_bonus', { p_game_id: s.gameId, p_round_id: r.id, p_participant_id: s.participantIds[0] });
    expect(await award()).toEqual({ awarded: true });
    expect(await award()).toEqual({ awarded: false });
    await expectRpcError(
      rpc(s.host, 'host_award_explanation_bonus', { p_game_id: s.gameId, p_round_id: r.id, p_participant_id: s.participantIds[1] }),
      'bonus_requires_correct',
    );
    expect((await state(s.players[0], s.gameId)).round.my_result.points).toBe(120);

    await expectRpcError(
      rpc(s.host, 'host_adjust_score', { p_game_id: s.gameId, p_participant_id: s.participantIds[1], p_delta: 10, p_reason: '' }),
      'reason_required',
    );
    await expectRpcError(
      rpc(s.host, 'host_adjust_score', { p_game_id: s.gameId, p_participant_id: s.participantIds[1], p_delta: -5, p_reason: 'Typo fix' }),
      'negative_total',
    );
    expect(
      await rpc(s.host, 'host_adjust_score', { p_game_id: s.gameId, p_participant_id: s.participantIds[1], p_delta: 50, p_reason: 'Accepted "Matrix 1999" on appeal' }),
    ).toEqual({ total: 50 });
    const audit = await sql(`select action, metadata from public.audit_log where game_id = $1 order by id`, [s.gameId]);
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['game_created', 'game_started', 'explanation_bonus', 'score_corrected']));
    expect(audit.find((a) => a.action === 'score_corrected')!.metadata).toMatchObject({ delta: 50 });
    await expectRpcError(
      rpc(s.players[0], 'host_adjust_score', { p_game_id: s.gameId, p_participant_id: s.participantIds[0], p_delta: 500, p_reason: 'I deserve it' }),
      'host_login_required',
    );
  });
});

describe('leaderboard tie-breaking & streaks', () => {
  it('ranks by total, then correct count, then faster cumulative correct time; tracks streaks', async () => {
    const s = await setupGame({ players: 3, start: true, questionSlugs: ['H01', 'B01', 'H02'] });
    const [a, b, c] = s.players;
    const play = async (pos: number, answers: [any, string, number][]) => {
      const r = await currentRound(s.gameId);
      expect(r.question_index).toBe(pos);
      for (const [p, ans, responseMs] of answers) {
        await submit(p, r.id, ans);
        await sql(`update public.submissions set response_ms = $3 where round_id = $1 and participant_id = (select id from public.participants where user_id = $2 and game_id = $4)`, [r.id, p.id, responseMs, s.gameId]);
      }
      await rpc(s.host, 'host_close_round', { p_game_id: s.gameId });
      await rpc(s.host, 'host_advance', { p_game_id: s.gameId, p_expected_position: pos });
    };
    await play(1, [[a, 'The Matrix', 5000], [b, 'The Matrix', 4000], [c, 'Nope', 1000]]);
    await play(2, [[a, 'Lagaan', 5000], [b, 'Lagaan', 9000], [c, 'Lagaan', 1000]]);
    await play(3, [[a, 'Nope', 1000], [b, 'Nope', 1000], [c, 'The Devil Wears Prada', 1000]]);
    const res = await rpc(s.host, 'get_results', { p_game_id: s.gameId });
    // a and b both 200 pts / 2 correct; a cumulative 10s vs b 13s → a ahead. c 200 / 2 correct / 2s → first.
    expect(res.players.map((p: any) => [p.display_name, p.total, p.correct, p.rank])).toEqual([
      ['Player 3', 200, 2, 1],
      ['Player 1', 200, 2, 2],
      ['Player 2', 200, 2, 3],
    ]);
    const p3 = res.players[0];
    expect(p3).toMatchObject({ best_streak: 2, current_streak: 2, accuracy: 66.7, avg_correct_ms: 1000 });
    expect(res.players[1]).toMatchObject({ best_streak: 2, current_streak: 0 });
    expect(p3).toMatchObject({ hollywood_correct: 1, hollywood_total: 2, bollywood_correct: 1, bollywood_total: 1, incorrect: 1, unanswered: 0 });
    expect(res.hardest[0]).toMatchObject({ position: 3, correct_rate: 33.3 });
    expect(res.matrix).toHaveLength(9);
    const playerView = await rpc(a, 'get_results', { p_game_id: s.gameId });
    expect(playerView.matrix).toBeNull();
    expect(playerView.my_questions.map((q: any) => q.is_correct)).toEqual([true, true, false]);
  });

  it('refuses results before the game completes', async () => {
    const s = await setupGame({ players: 1, start: true });
    await expectRpcError(rpc(s.players[0], 'get_results', { p_game_id: s.gameId }), 'results_not_ready');
  });
});
