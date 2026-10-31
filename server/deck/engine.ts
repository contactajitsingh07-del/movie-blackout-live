import { CATALOG, parseSettings, type Settings } from '../../shared/deck/catalog.js';
import type { DeckGameId, HostAction, PlayerInfo, ScoreRow, SessionStatus, SessionView, Team, ViewerRole } from '../../shared/deck/protocol.js';

// Pure, deterministic game engine. The API layer loads a session's state,
// runs one of these functions on a copy, and saves it back with an atomic
// compare-and-swap. Nothing here touches the network or the clock directly:
// time and randomness arrive through Ctx, which keeps every game testable.

export class GameError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export type DeckPlayer = {
  id: string;
  name: string;
  key: string;
  joinedAt: number;
  removed?: boolean;
  team?: Team;
};

export type BaseState = {
  v: 1;
  id: string;
  code: string;
  gameId: DeckGameId;
  title: string;
  hostId: string;
  status: SessionStatus;
  settings: Settings;
  players: DeckPlayer[];
  scores: Record<string, number>;
  game: GameStateBase | null;
  paused: { at: number; remaining: number | null } | null;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  results: ScoreRow[] | null;
};

export type GameStateBase = {
  /** Absolute server time (ms) at which the current phase ends. */
  deadline: number | null;
  /** Length of the current phase, for countdown rings. */
  phaseMs: number | null;
  over?: boolean;
};

export type Ctx = {
  now: number;
  rng: () => number;
  /** Set by a module to save without notifying every client (e.g. drawing strokes). */
  silent?: boolean;
};

export type Viewer = { role: 'host' } | { role: 'display' } | { role: 'player'; id: string };

export interface GameModule<GS extends GameStateBase = GameStateBase> {
  id: DeckGameId;
  start(base: BaseState, ctx: Ctx): GS;
  act(base: BaseState, gs: GS, playerId: string, action: Record<string, unknown>, ctx: Ctx): void;
  hostAct?(base: BaseState, gs: GS, action: Record<string, unknown>, ctx: Ctx): void;
  /** Called when the phase deadline passes. Must move on (new deadline) or set gs.over. */
  advance(base: BaseState, gs: GS, ctx: Ctx): void;
  view(base: BaseState, gs: GS, viewer: Viewer, ctx: Ctx): unknown;
  onJoin?(base: BaseState, gs: GS, player: DeckPlayer, ctx: Ctx): void;
  onRemove?(base: BaseState, gs: GS, playerId: string, ctx: Ctx): void;
  onResume?(gs: GS, deltaMs: number): void;
}

// ---------------------------------------------------------------------------
// Helpers shared by game modules
// ---------------------------------------------------------------------------
export function activePlayers(base: BaseState): DeckPlayer[] {
  return base.players.filter((p) => !p.removed);
}

export function isActive(base: BaseState, id: string): boolean {
  return base.players.some((p) => p.id === id && !p.removed);
}

export function playerName(base: BaseState, id: string): string {
  return base.players.find((p) => p.id === id)?.name ?? 'Player';
}

export function award(base: BaseState, playerId: string, points: number) {
  if (!Number.isFinite(points) || points === 0) return;
  base.scores[playerId] = (base.scores[playerId] ?? 0) + Math.round(points);
}

export function setPhase(gs: GameStateBase, ctx: Ctx, ms: number | null) {
  gs.phaseMs = ms;
  gs.deadline = ms === null ? null : ctx.now + ms;
}

export function shuffle<T>(arr: readonly T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function pick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

/** Trims, collapses whitespace and strips control characters. */
export function cleanText(raw: unknown, max: number, min = 1): string {
  if (typeof raw !== 'string') throw new GameError('invalid_text');
  // eslint-disable-next-line no-control-regex
  const s = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length < min || s.length > max) throw new GameError('invalid_text');
  return s;
}

export function int(raw: unknown, min: number, max: number): number {
  const n = typeof raw === 'number' ? raw : Number.NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new GameError('invalid_action');
  return n;
}

/** Plurality winner of a vote map; null on a tie or no votes. */
export function plurality(votes: Record<string, string>, rng?: () => number, breakTies = false): string | null {
  const counts = new Map<string, number>();
  for (const v of Object.values(votes)) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string[] = [];
  let max = 0;
  for (const [k, c] of counts) {
    if (c > max) {
      max = c;
      best = [k];
    } else if (c === max) best.push(k);
  }
  if (best.length === 1) return best[0]!;
  if (best.length > 1 && breakTies && rng) return pick(best.sort(), rng);
  return null;
}

// ---------------------------------------------------------------------------
// Session lifecycle
// ---------------------------------------------------------------------------
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u;

export function newSession(input: { hostId: string; gameId: DeckGameId; title: string; settings: unknown; now: number }): BaseState {
  const meta = CATALOG[input.gameId];
  if (!meta) throw new GameError('not_found');
  const parsed = parseSettings(meta.settings, input.settings);
  if (!parsed.ok) throw new GameError('invalid_settings');
  const title = cleanText(input.title || meta.name, 120);
  return {
    v: 1,
    id: '',
    code: '',
    gameId: input.gameId,
    title,
    hostId: input.hostId,
    status: 'lobby',
    settings: parsed.settings,
    players: [],
    scores: {},
    game: null,
    paused: null,
    createdAt: input.now,
    startedAt: null,
    endedAt: null,
    results: null,
  };
}

export function joinSession(
  base: BaseState,
  modules: Record<DeckGameId, GameModule<any>>,
  userId: string,
  rawName: unknown,
  ctx: Ctx,
): DeckPlayer {
  const existing = base.players.find((p) => p.id === userId);
  if (existing) {
    if (existing.removed) throw new GameError('removed');
    return existing; // reconnect: same player, same points
  }
  if (userId === base.hostId) throw new GameError('host_cannot_join');
  const meta = CATALOG[base.gameId];
  if (base.status === 'finished' || base.status === 'cancelled') throw new GameError('game_started');
  if (base.status === 'playing' && (!meta.lateJoin || base.game?.over)) throw new GameError('game_started');
  let name: string;
  try {
    name = cleanText(rawName, 24, 2);
  } catch {
    throw new GameError('invalid_name');
  }
  if (!NAME_RE.test(name)) throw new GameError('invalid_name');
  const key = name.toLowerCase();
  if (activePlayers(base).some((p) => p.key === key)) throw new GameError('name_taken');
  if (activePlayers(base).length >= meta.maxPlayers) throw new GameError('room_full');
  const player: DeckPlayer = { id: userId, name, key, joinedAt: ctx.now };
  base.players.push(player);
  base.scores[userId] ??= 0;
  if (base.status === 'playing' && base.game) modules[base.gameId].onJoin?.(base, base.game, player, ctx);
  return player;
}

export function startSession(base: BaseState, modules: Record<DeckGameId, GameModule<any>>, ctx: Ctx) {
  if (base.status !== 'lobby') throw new GameError('invalid_action');
  if (activePlayers(base).length < CATALOG[base.gameId].minPlayers) throw new GameError('not_enough_players');
  base.game = modules[base.gameId].start(base, ctx);
  base.status = 'playing';
  base.startedAt = ctx.now;
  tick(base, modules, ctx);
}

export function playerAction(
  base: BaseState,
  modules: Record<DeckGameId, GameModule<any>>,
  playerId: string,
  action: Record<string, unknown>,
  ctx: Ctx,
) {
  tick(base, modules, ctx);
  if (base.status !== 'playing' || !base.game) throw new GameError('not_playing');
  if (base.paused) throw new GameError('paused');
  if (!isActive(base, playerId)) throw new GameError('removed');
  modules[base.gameId].act(base, base.game, playerId, action, ctx);
  tick(base, modules, ctx);
}

export function hostAction(base: BaseState, modules: Record<DeckGameId, GameModule<any>>, action: HostAction, ctx: Ctx) {
  tick(base, modules, ctx);
  const gs = base.game;
  switch (action.type) {
    case 'start':
      startSession(base, modules, ctx);
      return;
    case 'pause':
      if (base.status !== 'playing' || !gs || base.paused) throw new GameError('invalid_action');
      base.paused = { at: ctx.now, remaining: gs.deadline === null ? null : Math.max(0, gs.deadline - ctx.now) };
      return;
    case 'resume': {
      if (!base.paused || !gs) throw new GameError('invalid_action');
      const delta = ctx.now - base.paused.at;
      if (gs.deadline !== null) gs.deadline += delta;
      modules[base.gameId].onResume?.(gs, delta);
      base.paused = null;
      tick(base, modules, ctx);
      return;
    }
    case 'skip':
      if (base.status !== 'playing' || !gs) throw new GameError('invalid_action');
      if (base.paused) {
        base.paused = null;
      }
      gs.deadline = ctx.now;
      tick(base, modules, ctx);
      return;
    case 'end':
      if (base.status === 'lobby') {
        base.status = 'cancelled';
        base.endedAt = ctx.now;
        return;
      }
      if (base.status === 'playing') finish(base, ctx);
      return;
    case 'kick': {
      const p = base.players.find((x) => x.id === action.playerId);
      if (!p || p.removed) throw new GameError('invalid_action');
      p.removed = true;
      if (base.status === 'playing' && gs) {
        modules[base.gameId].onRemove?.(base, gs, p.id, ctx);
        tick(base, modules, ctx);
      }
      return;
    }
    case 'game': {
      if (base.status !== 'playing' || !gs) throw new GameError('not_playing');
      const fn = modules[base.gameId].hostAct;
      if (!fn) throw new GameError('invalid_action');
      fn(base, gs, action.action ?? {}, ctx);
      tick(base, modules, ctx);
      return;
    }
    default:
      throw new GameError('invalid_action');
  }
}

/** Advances phases whose deadline has passed. Returns true if anything changed. */
export function tick(base: BaseState, modules: Record<DeckGameId, GameModule<any>>, ctx: Ctx): boolean {
  if (base.status !== 'playing' || !base.game || base.paused) return false;
  const mod = modules[base.gameId];
  let changed = false;
  for (let i = 0; i < 400; i++) {
    const gs = base.game;
    if (gs.over) break;
    if (gs.deadline === null || ctx.now < gs.deadline) break;
    mod.advance(base, gs, ctx);
    changed = true;
  }
  if (base.game.over) {
    finish(base, ctx);
    changed = true;
  }
  return changed;
}

export function finish(base: BaseState, ctx: Ctx) {
  if (base.status === 'finished') return;
  base.status = 'finished';
  base.endedAt = ctx.now;
  if (base.game) {
    base.game.over = true;
    base.game.deadline = null;
  }
  base.paused = null;
  base.results = scoreRows(base);
}

export function scoreRows(base: BaseState): ScoreRow[] {
  const rows = activePlayers(base)
    .map((p) => ({ id: p.id, name: p.name, score: base.scores[p.id] ?? 0, team: p.team, joinedAt: p.joinedAt }))
    .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
  let rank = 0;
  return rows.map((r, i) => {
    if (i === 0 || rows[i - 1]!.score !== r.score) rank = i + 1;
    const out: ScoreRow = { id: r.id, name: r.name, score: r.score, rank };
    if (r.team) out.team = r.team;
    return out;
  });
}

export function viewFor(
  base: BaseState,
  modules: Record<DeckGameId, GameModule<any>>,
  viewer: Viewer,
  ctx: Ctx,
  presence: { online: Set<string>; hostOnline: boolean },
  version: number,
): SessionView {
  const role: ViewerRole = viewer.role;
  const me = viewer.role === 'player' ? base.players.find((p) => p.id === viewer.id) ?? null : null;
  const players: PlayerInfo[] = activePlayers(base).map((p) => {
    const info: PlayerInfo = { id: p.id, name: p.name, online: presence.online.has(p.id) };
    if (p.team) info.team = p.team;
    return info;
  });
  const gs = base.game;
  return {
    id: base.id,
    code: base.code,
    gameId: base.gameId,
    title: base.title,
    status: base.status,
    version,
    serverNow: ctx.now,
    role,
    me: me ? { id: me.id, name: me.name } : null,
    players,
    scores: base.results ?? scoreRows(base),
    paused: Boolean(base.paused),
    settings: publicSettings(base.settings),
    hostOnline: presence.hostOnline,
    deadline: gs?.deadline ?? null,
    pausedRemaining: base.paused?.remaining ?? null,
    phaseMs: gs?.phaseMs ?? null,
    game: gs ? (modules[base.gameId].view(base, gs, viewer, ctx) as never) : null,
  };
}

/** Custom content (questions, words) stays server-side. */
function publicSettings(s: Settings): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) if (k !== 'custom') out[k] = v;
  return out;
}

/** Seeded PRNG for tests and reproducible simulations. */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
