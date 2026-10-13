import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, currentRound, expireRound, rpc, setupGame, sql } from './harness';

afterAll(closeDb);

const PLAYERS = 15;

describe(`concurrency with ${PLAYERS} simultaneous players`, () => {
  it('accepts simultaneous submissions and scores every player exactly once when many clients hit the deadline together', async () => {
    const s = await setupGame({ players: PLAYERS, start: true });
    const r = await currentRound(s.gameId);
    const answers = s.players.map((_, i) => (i % 3 === 0 ? 'Inception' : i % 2 === 0 ? 'Matrix' : 'The Matrix'));
    const results = await Promise.all(s.players.map((p, i) => rpc(p, 'submit_answer', { p_round_id: r.id, p_answer: answers[i] })));
    expect(results.every((x) => x.ok)).toBe(true);

    await expireRound(r.id);
    // Every client (and the host) polls at the same moment after the deadline.
    const reads = await Promise.all([
      ...s.players.map((p) => rpc(p, 'get_game_state', { p_game_id: s.gameId })),
      rpc(s.host, 'get_host_state', { p_game_id: s.gameId }),
      rpc(s.host, 'get_host_state', { p_game_id: s.gameId }),
    ]);
    expect(reads.every((st) => st.round.status === 'revealed')).toBe(true);

    const correct = answers.filter((a) => a !== 'Inception').length;
    const [{ n, total }] = await sql(`select count(*)::int as n, sum(delta)::int as total from public.score_ledger where round_id = $1`, [r.id]);
    expect(n).toBe(correct);
    expect(total).toBe(correct * 100);
    const events = await sql(`select count(*)::int as n from public.game_events where game_id = $1 and type = 'question_closed'`, [s.gameId]);
    expect(events[0]!.n).toBe(1);
    // Everyone sees the same leaderboard.
    const boards = new Set(reads.map((st) => JSON.stringify(st.leaderboard)));
    expect(boards.size).toBe(1);
  });

  it('never leaves an accepted submission unscored when submissions race the close', async () => {
    const s = await setupGame({ players: PLAYERS, start: true });
    const r = await currentRound(s.gameId);
    const submits = s.players.map((p, i) =>
      new Promise((res) => setTimeout(res, i * 2)).then(() => rpc(p, 'submit_answer', { p_round_id: r.id, p_answer: 'The Matrix' })),
    );
    const close = new Promise((res) => setTimeout(res, 12)).then(() => rpc(s.host, 'host_close_round', { p_game_id: s.gameId }));
    const [closeRes, ...subs] = await Promise.all([close, ...submits]);
    expect(closeRes).toEqual({ closed: true });
    const accepted = subs.filter((x: any) => x.ok).length;
    const rejected = subs.filter((x: any) => !x.ok);
    expect(accepted + rejected.length).toBe(PLAYERS);
    expect(rejected.every((x: any) => x.error === 'round_closed')).toBe(true);
    const rows = await sql(`select awarded_points from public.submissions where round_id = $1`, [r.id]);
    expect(rows).toHaveLength(accepted);
    expect(rows.every((x) => x.awarded_points === 100)).toBe(true);
    const [{ n }] = await sql(`select count(*)::int as n from public.score_ledger where round_id = $1`, [r.id]);
    expect(n).toBe(accepted);
  });

  it('rejects every submission that arrives after the deadline, whatever the client clock says', async () => {
    const s = await setupGame({ players: PLAYERS, start: true });
    const r = await currentRound(s.gameId);
    await expireRound(r.id, 1);
    const subs = await Promise.all(s.players.map((p) => rpc(p, 'submit_answer', { p_round_id: r.id, p_answer: 'The Matrix' })));
    expect(subs.every((x) => !x.ok && x.error === 'round_closed')).toBe(true);
    const [{ n }] = await sql(`select count(*)::int as n from public.submissions where round_id = $1`, [r.id]);
    expect(n).toBe(0);
  });

  it('treats duplicate/replayed requests idempotently', async () => {
    const s = await setupGame({ players: 1, start: true, settings: { allow_answer_change: false } });
    const r = await currentRound(s.gameId);
    const p = s.players[0]!;
    const burst = await Promise.all(Array.from({ length: 10 }, () => rpc(p, 'submit_answer', { p_round_id: r.id, p_answer: 'The Matrix' })));
    expect(burst.filter((x) => x.ok)).toHaveLength(1);
    expect(burst.filter((x) => !x.ok).every((x) => x.error === 'already_submitted')).toBe(true);
    await rpc(s.host, 'host_close_round', { p_game_id: s.gameId });
    // Replaying close/reveal/score must not pay twice.
    await Promise.all([
      rpc(s.host, 'host_close_round', { p_game_id: s.gameId }),
      rpc(s.host, 'host_reveal_round', { p_game_id: s.gameId }),
      rpc(s.host, 'host_reveal_round', { p_game_id: s.gameId }),
    ]);
    const [{ total }] = await sql(`select sum(delta)::int as total from public.score_ledger where round_id = $1`, [r.id]);
    expect(total).toBe(100);
  });

  it('two simultaneous host advance requests move exactly one question', async () => {
    const s = await setupGame({ players: 2, start: true });
    const r = await currentRound(s.gameId);
    await rpc(s.host, 'host_close_round', { p_game_id: s.gameId });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => rpc(s.host, 'host_advance', { p_game_id: s.gameId, p_expected_position: 1 })),
    );
    expect(results.filter((x) => x.advanced)).toHaveLength(1);
    const now = await currentRound(s.gameId);
    expect(now.question_index).toBe(2);
    expect(now.id).not.toBe(r.id);
    const [{ n }] = await sql(`select count(*)::int as n from public.rounds where game_id = $1`, [s.gameId]);
    expect(n).toBe(2);
  });

  it('keeps points and the open question across refreshes and a host disconnect', async () => {
    const s = await setupGame({ players: PLAYERS, start: true });
    const r = await currentRound(s.gameId);
    await Promise.all(s.players.map((p) => rpc(p, 'submit_answer', { p_round_id: r.id, p_answer: 'The Matrix' })));
    // "Refresh": a brand new request from the same session sees its submission.
    const refreshed = await Promise.all(s.players.map((p) => rpc(p, 'get_game_state', { p_game_id: s.gameId })));
    expect(refreshed.every((st) => st.round.my_submission?.answer === 'The Matrix')).toBe(true);
    // Host goes away; the server-side deadline still closes the round on the next player read.
    await sql(`update public.games set host_last_seen_at = now() - interval '5 minutes' where id = $1`, [s.gameId]);
    await expireRound(r.id);
    const st = await rpc(s.players[3], 'get_game_state', { p_game_id: s.gameId });
    expect(st.game.host_online).toBe(false);
    expect(st.round.status).toBe('revealed');
    expect(st.me.total).toBe(100);
    // Rejoin with the room code (reconnect) keeps the same participant and score.
    const rejoin = await rpc(s.players[3], 'join_game', { p_room_code: s.roomCode, p_display_name: 'X', p_accept_rules: true });
    expect(rejoin).toMatchObject({ ok: true, reconnected: true, participant_id: s.participantIds[3] });
  });
});
