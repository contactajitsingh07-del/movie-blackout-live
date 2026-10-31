import { MODULES } from '../../../server/deck/games/index.js';
import {
  hostAction,
  joinSession,
  newSession,
  playerAction,
  seededRng,
  tick,
  viewFor,
  type BaseState,
  type Viewer,
} from '../../../server/deck/engine.js';
import type { DeckGameId, HostAction } from '../../../shared/deck/protocol.js';

/** A fully simulated session with a controllable clock. */
export function sim(gameId: DeckGameId, players: number, settings: Record<string, unknown> = {}, seed = 7) {
  let now = 1_700_000_000_000;
  const rng = seededRng(seed);
  const ctx = () => ({ now, rng });
  const s: BaseState = newSession({ hostId: 'host', gameId, title: 'Test', settings, now });
  s.id = 'session';
  s.code = 'ABCDEF';
  const ids: string[] = [];
  for (let i = 1; i <= players; i++) {
    const id = `p${i}`;
    joinSession(s, MODULES, id, `Player ${String(i).padStart(2, '0')}`, ctx());
    ids.push(id);
  }
  const api = {
    s,
    ids,
    get now() {
      return now;
    },
    act(pid: string, action: Record<string, unknown>) {
      playerAction(s, MODULES, pid, action, ctx());
    },
    host(action: HostAction) {
      hostAction(s, MODULES, action, ctx());
    },
    start() {
      hostAction(s, MODULES, { type: 'start' }, ctx());
    },
    wait(ms: number) {
      now += ms;
      tick(s, MODULES, ctx());
    },
    /** Jump to the current deadline and advance one phase. */
    next() {
      const d = s.game?.deadline;
      if (d === null || d === undefined) throw new Error('no deadline');
      now = Math.max(now, d);
      tick(s, MODULES, ctx());
    },
    view(viewer: Viewer = { role: 'display' }) {
      return viewFor(s, MODULES, viewer, ctx(), { online: new Set(ids), hostOnline: true }, 1);
    },
    game<T = any>(viewer: Viewer = { role: 'display' }): T {
      return api.view(viewer).game as T;
    },
    me(pid: string) {
      return api.game({ role: 'player', id: pid });
    },
    state<T = any>(): T {
      return s.game as T;
    },
  };
  return api;
}

export function expectGameError(fn: () => void, code: string) {
  try {
    fn();
  } catch (e) {
    if ((e as { code?: string }).code === code) return;
    throw new Error(`expected ${code}, got ${(e as Error).message}`);
  }
  throw new Error(`expected ${code}, but it succeeded`);
}
