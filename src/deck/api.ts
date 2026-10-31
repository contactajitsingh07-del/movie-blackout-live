import { supabase, ensurePlayerSession } from '@/lib/supabase';
import { AppError } from '@/lib/errors';
import type { DeckGameId, HostAction, SessionView } from '@shared/deck/protocol';

// Client for /api/deck. Every request carries the Supabase access token; the
// server derives the caller's role and returns only what that role may see.

async function token(player: boolean): Promise<string> {
  if (player) await ensurePlayerSession();
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new AppError('not_authenticated');
  return data.session.access_token;
}

async function request<T>(init: { method: 'GET' | 'POST'; query?: Record<string, string>; body?: unknown; player?: boolean }): Promise<T> {
  const qs = init.query ? `?${new URLSearchParams(init.query)}` : '';
  let res: Response;
  try {
    res = await fetch(`/api/deck${qs}`, {
      method: init.method,
      headers: { authorization: `Bearer ${await token(Boolean(init.player))}`, 'content-type': 'application/json' },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new AppError('network');
  }
  let json: { ok?: boolean; error?: string } & Record<string, unknown>;
  try {
    json = await res.json();
  } catch {
    throw new AppError(res.status >= 500 ? 'network' : 'invalid_action');
  }
  if (!res.ok || json.ok === false) throw new AppError(json.error ?? 'network');
  return json as T;
}

export type LookupResult = {
  id: string;
  gameId: DeckGameId;
  title: string;
  status: string;
  playerCount: number;
  alreadyJoined: boolean;
  accepting: boolean;
  full: boolean;
};

export type HostSessionRow = {
  id: string;
  code: string;
  game_id: DeckGameId;
  title: string;
  status: 'lobby' | 'playing' | 'finished' | 'cancelled';
  created_at: string;
  ended_at: string | null;
  players: number;
};

export type LeagueRow = { name: string; points: number; games: number; wins: number; rank: number; me: boolean };

export const deckApi = {
  create: (gameId: DeckGameId, title: string, settings: Record<string, unknown>) =>
    request<{ id: string; code: string }>({ method: 'POST', body: { op: 'create', gameId, title, settings } }),
  lookup: (code: string) => request<LookupResult>({ method: 'POST', body: { op: 'lookup', code }, player: true }),
  join: (code: string, name: string) => request<{ id: string }>({ method: 'POST', body: { op: 'join', code, name }, player: true }),
  state: (id: string, as?: 'display') =>
    request<{ view: SessionView }>({ method: 'GET', query: as ? { op: 'state', id, as } : { op: 'state', id } }).then((r) => r.view),
  act: (id: string, action: Record<string, unknown>) =>
    request<{ view: SessionView }>({ method: 'POST', body: { op: 'act', id, action }, player: true }).then((r) => r.view),
  host: (id: string, action: HostAction) => request<{ view: SessionView }>({ method: 'POST', body: { op: 'host', id, action } }).then((r) => r.view),
  history: () => request<{ sessions: HostSessionRow[] }>({ method: 'GET', query: { op: 'history' } }).then((r) => r.sessions ?? []),
  league: (days = 90) => request<{ rows: LeagueRow[] }>({ method: 'GET', query: { op: 'league', days: String(days) } }).then((r) => r.rows ?? []),
};
