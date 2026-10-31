import { describe, expect, it } from 'vitest';
import { MODULES } from '../../../server/deck/games/index.js';
import { joinSession, newSession, seededRng } from '../../../server/deck/engine.js';
import { CATALOG, parseSettings } from '../../../shared/deck/catalog.js';
import { DECK_GAME_IDS } from '../../../shared/deck/protocol.js';
import { expectGameError, sim } from './sim';

describe('catalog', () => {
  it('lists every deck game with valid default settings', () => {
    for (const id of DECK_GAME_IDS) {
      const meta = CATALOG[id];
      expect(meta.name).toBeTruthy();
      expect(meta.howToPlay.length).toBeGreaterThanOrEqual(3);
      expect(meta.maxPlayers).toBeGreaterThanOrEqual(13);
      expect(parseSettings(meta.settings, {}).ok).toBe(true);
      expect(MODULES[id].id).toBe(id);
    }
  });

  it('rejects out-of-range or malformed settings', () => {
    const f = CATALOG['fastest-finger'].settings;
    expect(parseSettings(f, { rounds: 999 }).ok).toBe(false);
    expect(parseSettings(f, { pack: 'nope' }).ok).toBe(false);
    expect(parseSettings(CATALOG.tambola.settings, { prizes: [] }).ok).toBe(false);
    expect(parseSettings(CATALOG.mafia.settings, { revealRoles: 'yes' }).ok).toBe(false);
    const ok = parseSettings(f, { rounds: 5, extra: 'dropped' });
    expect(ok.ok && ok.settings).toMatchObject({ rounds: 5, seconds: 20, pack: 'mixed' });
    expect(ok.ok && 'extra' in ok.settings).toBe(false);
  });
});

describe('joining', () => {
  it('validates names, blocks the host and duplicates, and reconnects returning players', () => {
    const t = sim('fastest-finger', 2);
    const ctx = { now: t.now, rng: seededRng(1) };
    expectGameError(() => joinSession(t.s, MODULES, 'host', 'Host', ctx), 'host_cannot_join');
    expectGameError(() => joinSession(t.s, MODULES, 'x', 'player 01', ctx), 'name_taken');
    expectGameError(() => joinSession(t.s, MODULES, 'x', 'A', ctx), 'invalid_name');
    expectGameError(() => joinSession(t.s, MODULES, 'x', '<b>hi</b>', ctx), 'invalid_name');
    const again = joinSession(t.s, MODULES, 'p1', 'Different', ctx);
    expect(again.name).toBe('Player 01');
    expect(t.s.players).toHaveLength(2);
  });

  it('enforces capacity and late-join rules per game', () => {
    const full = sim('mafia', 16);
    expectGameError(() => joinSession(full.s, MODULES, 'x', 'Seventeen', { now: 0, rng: Math.random }), 'room_full');
    const los = sim('last-one-standing', 3);
    los.start();
    expectGameError(() => joinSession(los.s, MODULES, 'late', 'Late', { now: los.now, rng: Math.random }), 'game_started');
    const tb = sim('tambola', 3);
    tb.start();
    joinSession(tb.s, MODULES, 'late', 'Late Comer', { now: tb.now, rng: seededRng(3) });
    expect(tb.state().tickets.late).toBeTruthy();
  });

  it('requires the minimum number of players to start', () => {
    const m = sim('mafia', 4);
    expectGameError(() => m.start(), 'not_enough_players');
    const s = sim('spy-grid', 3);
    expectGameError(() => s.start(), 'not_enough_players');
  });
});

describe('host controls', () => {
  it('pause freezes the deadline and resume restores the remaining time', () => {
    const t = sim('would-you-rather', 3, { seconds: 20 });
    t.start();
    const before = t.s.game!.deadline! - t.now;
    t.wait(5000);
    t.host({ type: 'pause' });
    expect(t.view().paused).toBe(true);
    expect(t.view().pausedRemaining).toBe(before - 5000);
    t.wait(60_000);
    expect(t.state().phase).toBe('question');
    expectGameError(() => t.act('p1', { type: 'pick', side: 'a' }), 'paused');
    t.host({ type: 'resume' });
    expect(t.s.game!.deadline! - t.now).toBe(before - 5000);
  });

  it('skip ends the current phase, kick removes a player, end finishes with results', () => {
    const t = sim('would-you-rather', 4, { rounds: 3 });
    t.start();
    t.host({ type: 'skip' });
    expect(t.state().phase).toBe('reveal');
    t.host({ type: 'kick', playerId: 'p2' });
    expect(t.view().players.map((p) => p.id)).not.toContain('p2');
    expectGameError(() => t.act('p2', { type: 'pick', side: 'a' }), 'removed');
    t.host({ type: 'end' });
    expect(t.s.status).toBe('finished');
    expect(t.s.results).toHaveLength(3);
  });

  it('ending a lobby cancels it', () => {
    const t = sim('tambola', 1);
    t.host({ type: 'end' });
    expect(t.s.status).toBe('cancelled');
  });

  it('never exposes host-written custom content in settings', () => {
    const t = sim('fastest-finger', 2, { custom: 'Secret? | Yes | No | Maybe | Never' });
    expect(t.view().settings).not.toHaveProperty('custom');
  });
});

describe('new session', () => {
  it('uses the game name as a default title and validates settings', () => {
    const s = newSession({ hostId: 'h', gameId: 'tambola', title: '', settings: {}, now: 0 });
    expect(s.title).toBe('Tambola');
    expectGameError(() => newSession({ hostId: 'h', gameId: 'tambola', title: 'x', settings: { callSeconds: 1 }, now: 0 }), 'invalid_settings');
  });
});
