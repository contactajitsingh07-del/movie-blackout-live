import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { inject } from 'vitest';

declare module 'vitest' {
  export interface ProvidedContext {
    dbUrl: string;
  }
}

export type TestUser = { id: string; anonymous: boolean; label: string };

const url = () => {
  const u = inject('dbUrl');
  if (!u) throw new Error('dbUrl not provided (global setup did not run)');
  return u;
};

let pool: pg.Pool | null = null;
export function db(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: url(), max: 40 });
  return pool;
}

export async function closeDb() {
  await pool?.end();
  pool = null;
}

/** Superuser query (test setup / time travel only). */
export async function sql<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = []) {
  return (await db().query<T>(text, params)).rows;
}

export async function createUser(anonymous: boolean, label = anonymous ? 'player' : 'host'): Promise<TestUser> {
  const id = randomUUID();
  await sql(`insert into auth.users (id, email, is_anonymous) values ($1, $2, $3)`, [
    id,
    anonymous ? null : `${label}-${id.slice(0, 6)}@example.test`,
    anonymous,
  ]);
  return { id, anonymous, label };
}

export class RpcError extends Error {
  constructor(
    public code: string,
    public detail?: string,
  ) {
    super(code);
  }
}

/**
 * Runs `fn` exactly the way PostgREST would: as role `authenticated`, with the
 * caller's JWT claims in `request.jwt.claims`, inside its own transaction.
 */
export async function asUser<T>(user: TestUser | null | undefined, fn: (c: pg.PoolClient) => Promise<T>, headers?: Record<string, string>): Promise<T> {
  const client = await db().connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${user ? 'authenticated' : 'anon'}`);
    const claims = user
      ? { sub: user.id, role: 'authenticated', is_anonymous: user.anonymous }
      : { role: 'anon' };
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    // Each simulated user gets its own client IP unless a test overrides it.
    const h = headers ?? (user ? { 'x-forwarded-for': `10.${parseInt(user.id.slice(0, 2), 16)}.${parseInt(user.id.slice(2, 4), 16)}.${parseInt(user.id.slice(4, 6), 16)}` } : {});
    await client.query(`select set_config('request.headers', $1, true)`, [JSON.stringify(h)]);
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    if (err instanceof Error && 'code' in err && (err as { code?: string }).code === 'P0001') {
      throw new RpcError(err.message, (err as { detail?: string }).detail);
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function rpc<T = any>(
  user: TestUser | null | undefined,
  fn: string,
  args: Record<string, unknown> = {},
  headers?: Record<string, string>,
): Promise<T> {
  const keys = Object.keys(args);
  const call = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`;
  return asUser(
    user,
    async (c) => (await c.query(call, keys.map((k) => args[k]))).rows[0]?.r as T,
    headers,
  );
}

export async function expectRpcError(p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (e) {
    if (e instanceof RpcError) {
      if (e.code !== code) throw new Error(`expected error ${code}, got ${e.code}`);
      return e;
    }
    throw e;
  }
  throw new Error(`expected error ${code}, but call succeeded`);
}

// ---------------------------------------------------------------------------
// Scenario helpers
// ---------------------------------------------------------------------------
export type Scenario = {
  host: TestUser;
  gameId: string;
  roomCode: string;
  players: TestUser[];
  participantIds: string[];
};

export async function setupGame(opts: {
  players?: number;
  settings?: Record<string, unknown>;
  questionSlugs?: string[];
  gameType?: 'rebus';
  start?: boolean;
} = {}): Promise<Scenario> {
  const host = await createUser(false);
  let questionIds: string[] | null = null;
  if (opts.questionSlugs) {
    const rows = await sql<{ id: string; slug: string }>(
      `select id, slug from public.question_bank where slug = any($1)`,
      [opts.questionSlugs],
    );
    questionIds = opts.questionSlugs.map((s) => rows.find((r) => r.slug === s)!.id);
  }
  const gameId = await rpc<string>(host, 'host_create_game', {
    p_title: 'Test game',
    p_description: null,
    p_settings: opts.settings ? JSON.stringify(opts.settings) : null,
    p_question_ids: questionIds,
    ...(opts.gameType ? { p_game_type: opts.gameType } : {}),
  });
  await rpc(host, 'host_open_lobby', { p_game_id: gameId });
  const [{ room_code }] = await sql<{ room_code: string }>(`select room_code from public.games where id = $1`, [gameId]);
  const players: TestUser[] = [];
  const participantIds: string[] = [];
  for (let i = 0; i < (opts.players ?? 0); i++) {
    const p = await createUser(true, `p${i + 1}`);
    const res = await rpc(p, 'join_game', {
      p_room_code: room_code,
      p_display_name: `Player ${i + 1}`,
      p_accept_rules: true,
    });
    if (!res.ok) throw new Error(`join failed: ${res.error}`);
    players.push(p);
    participantIds.push(res.participant_id);
  }
  if (opts.start) {
    await rpc(host, 'host_start_game', { p_game_id: gameId });
  }
  return { host, gameId, roomCode: room_code, players, participantIds };
}

export async function currentRound(gameId: string) {
  const [row] = await sql<{ id: string; status: string; question_index: number; ends_at: Date }>(
    `select r.id, r.status, r.question_index, r.ends_at from public.rounds r
       join public.games g on g.current_round_id = r.id where g.id = $1`,
    [gameId],
  );
  return row!;
}

/** Time travel: move the open round's deadline into the past. */
export async function expireRound(roundId: string, msAgo = 50) {
  await sql(`update public.rounds set ends_at = clock_timestamp() - make_interval(secs => $2 / 1000.0) where id = $1`, [
    roundId,
    msAgo,
  ]);
}

export async function answerFor(gameId: string, position: number) {
  const [row] = await sql<{ movie_title: string }>(
    `select movie_title from public.game_questions where game_id = $1 and position = $2`,
    [gameId, position],
  );
  return row!.movie_title;
}
