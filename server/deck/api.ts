import { webcrypto } from 'node:crypto';
import { CATALOG } from '../../shared/deck/catalog.js';
import { DECK_GAME_IDS, type DeckGameId, type HostAction } from '../../shared/deck/protocol.js';
import {
  GameError,
  hostAction,
  joinSession,
  newSession,
  playerAction,
  tick,
  viewFor,
  type BaseState,
  type Ctx,
  type Viewer,
} from './engine.js';
import { MODULES } from './games/index.js';

// HTTP layer for deck games: /api/deck. Runs on Vercel (Node.js) and in the
// Vite dev/preview server. It verifies the caller with Supabase Auth, loads the
// session through service-only RPCs, runs the pure engine, and saves with an
// atomic compare-and-swap. Clients only ever receive role-filtered views.

export type DeckEnv = { supabaseUrl: string; serviceKey: string };

export function readDeckEnv(): DeckEnv | null {
  const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;
  return { supabaseUrl: supabaseUrl.replace(/\/$/, ''), serviceKey };
}

function adminHeaders(key: string): Record<string, string> {
  return key.startsWith('eyJ') ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

const fail = (code: string, status = 400) => json(status, { ok: false, error: code });

class ApiError extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

async function rpc<T>(env: DeckEnv, fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${env.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { ...adminHeaders(env.serviceKey), 'content-type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`rpc ${fn} failed (${res.status}): ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}

// --- auth -----------------------------------------------------------------
type User = { id: string; anonymous: boolean };
const userCache = new Map<string, { user: User; until: number }>();

async function authenticate(req: Request, env: DeckEnv): Promise<User> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw new ApiError('not_authenticated', 401);
  const hit = userCache.get(token);
  if (hit && hit.until > Date.now()) return hit.user;
  const res = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: env.serviceKey },
  });
  if (!res.ok) throw new ApiError('not_authenticated', 401);
  const body = (await res.json()) as { id?: string; is_anonymous?: boolean };
  if (!body.id) throw new ApiError('not_authenticated', 401);
  const user = { id: body.id, anonymous: Boolean(body.is_anonymous) };
  if (userCache.size > 2000) userCache.clear();
  userCache.set(token, { user, until: Date.now() + 60_000 });
  return user;
}

// --- session storage ------------------------------------------------------
type Row = {
  id: string;
  code: string;
  host_id: string;
  status: string;
  version: number;
  state: BaseState;
  host_online: boolean;
  online: string[];
};

function rng(): () => number {
  const buf = new Uint32Array(64);
  let i = 64;
  return () => {
    if (i >= 64) {
      webcrypto.getRandomValues(buf);
      i = 0;
    }
    return buf[i++]! / 4294967296;
  };
}

async function load(env: DeckEnv, id: string): Promise<Row> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new ApiError('not_found', 404);
  const row = await rpc<Row | null>(env, 'deck_load', { p_id: id });
  if (!row) throw new ApiError('not_found', 404);
  row.state.id = row.id;
  row.state.code = row.code;
  return row;
}

async function recordResults(env: DeckEnv, state: BaseState) {
  if (!state.results?.length) return;
  await rpc(env, 'deck_record_results', {
    p_id: state.id,
    p_rows: state.results.map((r) => ({ user_id: r.id, name: r.name, points: r.score, rank: r.rank })),
  });
}

/**
 * Load → apply → compare-and-swap save, retrying on conflicts. Concurrent
 * actions from many players serialize here without ever losing one.
 */
async function mutate(env: DeckEnv, id: string, apply: (state: BaseState, ctx: Ctx, row: Row) => void): Promise<{ row: Row; ctx: Ctx }> {
  for (let attempt = 0; attempt < 15; attempt++) {
    const row = await load(env, id);
    const prevStatus = row.state.status;
    const before = JSON.stringify(row.state);
    const ctx: Ctx = { now: Date.now(), rng: rng() };
    apply(row.state, ctx, row);
    if (JSON.stringify(row.state) === before) return { row, ctx };
    const saved = await rpc<number | null>(env, 'deck_save', {
      p_id: id,
      p_expected: row.version,
      p_state: row.state,
      p_status: row.state.status,
      p_events: ctx.silent ? [] : ['state'],
    });
    if (saved !== null) {
      row.version = saved;
      if (row.state.status === 'finished' && prevStatus !== 'finished') await recordResults(env, row.state);
      return { row, ctx };
    }
    await new Promise((r) => setTimeout(r, 15 + Math.random() * 60 * (attempt + 1)));
  }
  throw new ApiError('conflict', 409);
}

function viewerFor(row: Row, user: User, asDisplay: boolean): Viewer {
  if (row.host_id === user.id && !user.anonymous) return asDisplay ? { role: 'display' } : { role: 'host' };
  const p = row.state.players.find((x) => x.id === user.id);
  if (!p) throw new ApiError('not_found', 404);
  if (p.removed) throw new ApiError('removed', 403);
  return { role: 'player', id: user.id };
}

function render(row: Row, viewer: Viewer, ctx: Ctx) {
  const online = new Set(row.online ?? []);
  return viewFor(row.state, MODULES, viewer, ctx, { online, hostOnline: row.host_online }, row.version);
}

async function limit(env: DeckEnv, key: string, max: number, windowSeconds: number) {
  const ok = await rpc<boolean>(env, 'deck_rate', { p_key: key, p_max: max, p_window: windowSeconds });
  if (!ok) throw new ApiError('rate_limited', 429);
}

// --- handler --------------------------------------------------------------
export async function handleDeck(req: Request, env: DeckEnv | null = readDeckEnv()): Promise<Response> {
  if (!env) return fail('server_not_configured', 500);
  try {
    const url = new URL(req.url);
    const user = await authenticate(req, env);

    if (req.method === 'GET') {
      const op = url.searchParams.get('op');
      if (op === 'state') return await opState(env, user, url.searchParams.get('id') ?? '', url.searchParams.get('as') === 'display');
      if (op === 'history') {
        if (user.anonymous) throw new ApiError('host_login_required', 403);
        return json(200, { ok: true, sessions: await rpc(env, 'deck_host_sessions', { p_host: user.id }) });
      }
      if (op === 'league') {
        const days = Math.min(400, Math.max(1, Number(url.searchParams.get('days') ?? 90) || 90));
        const since = new Date(Date.now() - days * 86_400_000).toISOString();
        const rows = await rpc<{ user_id: string; name: string; points: number; games: number; wins: number; rank: number }[]>(env, 'deck_league', { p_since: since });
        // Never hand out other players' session ids.
        return json(200, { ok: true, rows: rows.slice(0, 200).map(({ user_id, ...r }) => ({ ...r, me: user_id === user.id })) });
      }
      return fail('not_found', 404);
    }

    if (req.method !== 'POST') return fail('invalid_action', 405);
    const raw = await req.text();
    if (raw.length > 256_000) return fail('invalid_action', 413);
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return fail('invalid_action');
    }

    switch (body.op) {
      case 'create': {
        if (user.anonymous) throw new ApiError('host_login_required', 403);
        const gameId = body.gameId as DeckGameId;
        if (!DECK_GAME_IDS.includes(gameId)) throw new ApiError('not_found', 404);
        await limit(env, `deckcreate:${user.id}`, 60, 3600);
        const state = newSession({ hostId: user.id, gameId, title: String(body.title ?? ''), settings: body.settings, now: Date.now() });
        const created = await rpc<{ id: string; code: string }>(env, 'deck_create', {
          p_host: user.id,
          p_game: gameId,
          p_title: state.title,
          p_state: state,
        });
        return json(200, { ok: true, ...created });
      }
      case 'lookup': {
        await limit(env, `decklookup:${user.id}`, 40, 600);
        const found = await rpc<{ id: string; game_id: DeckGameId; title: string; status: string; host_id: string } | null>(env, 'deck_lookup', {
          p_code: String(body.code ?? ''),
        });
        if (!found) return fail('room_not_found', 404);
        const row = await load(env, found.id);
        const me = row.state.players.find((p) => p.id === user.id);
        const meta = CATALOG[found.game_id];
        return json(200, {
          ok: true,
          id: found.id,
          gameId: found.game_id,
          title: found.title,
          status: found.status,
          playerCount: row.state.players.filter((p) => !p.removed).length,
          alreadyJoined: Boolean(me && !me.removed),
          accepting: found.status === 'lobby' || (found.status === 'playing' && meta.lateJoin),
          full: row.state.players.filter((p) => !p.removed).length >= meta.maxPlayers,
        });
      }
      case 'join': {
        await limit(env, `deckjoin:${user.id}`, 20, 600);
        const found = await rpc<{ id: string } | null>(env, 'deck_lookup', { p_code: String(body.code ?? '') });
        if (!found) return fail('room_not_found', 404);
        let name = '';
        await mutate(env, found.id, (state, ctx) => {
          name = joinSession(state, MODULES, user.id, body.name, ctx).name;
        });
        await rpc(env, 'deck_add_member', { p_id: found.id, p_user: user.id, p_name: name });
        return json(200, { ok: true, id: found.id });
      }
      case 'act': {
        await limit(env, `deckact:${user.id}`, 300, 60);
        const id = String(body.id ?? '');
        const action = (body.action ?? {}) as Record<string, unknown>;
        const { row, ctx } = await mutate(env, id, (state, c, r) => {
          const viewer = viewerFor(r, user, false);
          if (viewer.role !== 'player') throw new ApiError('invalid_action', 403);
          playerAction(state, MODULES, user.id, action, c);
        });
        return json(200, { ok: true, view: render(row, { role: 'player', id: user.id }, ctx) });
      }
      case 'host': {
        if (user.anonymous) throw new ApiError('host_login_required', 403);
        const id = String(body.id ?? '');
        const action = (body.action ?? {}) as HostAction;
        const { row, ctx } = await mutate(env, id, (state, c, r) => {
          if (r.host_id !== user.id) throw new ApiError('not_found', 404);
          hostAction(state, MODULES, action, c);
        });
        return json(200, { ok: true, view: render(row, { role: 'host' }, ctx) });
      }
      default:
        return fail('invalid_action');
    }
  } catch (e) {
    if (e instanceof ApiError) return fail(e.code, e.status);
    if (e instanceof GameError) return fail(e.code, 400);
    console.error('[deck]', e);
    return fail('server_error', 500);
  }
}

async function opState(env: DeckEnv, user: User, id: string, asDisplay: boolean) {
  const first = await load(env, id);
  const viewer = viewerFor(first, user, asDisplay);
  await rpc(env, 'deck_touch', { p_id: id, p_user: user.id, p_host: viewer.role !== 'player' });
  // Advance any expired phase. Whoever reads first after a deadline moves the
  // game on; everyone else simply sees the result.
  const probe: Ctx = { now: Date.now(), rng: rng() };
  const copy = structuredClone(first.state);
  if (tick(copy, MODULES, probe)) {
    const { row, ctx } = await mutate(env, id, (state, c) => {
      tick(state, MODULES, c);
    });
    return json(200, { ok: true, view: render(row, viewer, ctx) });
  }
  return json(200, { ok: true, view: render(first, viewer, probe) });
}
