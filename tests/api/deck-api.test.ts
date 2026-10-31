// Integration test for /api/deck against the local stack
// (`node scripts/local-stack.mjs` must be running). Run: npx vitest run tests/api
import { describe, expect, it } from 'vitest';
import { handleDeck } from '../../server/deck/api';
// @ts-expect-error — plain ESM helper
import { STACK_ANON_KEY, STACK_SERVICE_KEY, STACK_URL } from '../../e2e/stack-keys.mjs';

const env = { supabaseUrl: STACK_URL as string, serviceKey: STACK_SERVICE_KEY as string };

async function signUpHost() {
  const email = `host${Date.now()}${Math.random().toString(36).slice(2, 6)}@test.local`;
  const r = await fetch(`${STACK_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: STACK_ANON_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password-123456' }),
  });
  const b = (await r.json()) as { access_token: string };
  return b.access_token;
}
async function anon() {
  const r = await fetch(`${STACK_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: STACK_ANON_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });
  return ((await r.json()) as { access_token: string }).access_token;
}
async function call(token: string, body?: unknown, query = '') {
  const req = new Request(`http://x/api/deck${query}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const res = await handleDeck(req, env);
  return { status: res.status, body: (await res.json()) as any };
}

describe('deck API (local stack)', () => {
  it('runs a 13-player Would You Rather session end to end with concurrent actions', async () => {
    const host = await signUpHost();
    const player0 = await anon();
    expect((await call(player0, { op: 'create', gameId: 'would-you-rather' })).body.error).toBe('host_login_required');
    const created = await call(host, { op: 'create', gameId: 'would-you-rather', title: 'Diwali lunch', settings: { rounds: 3, seconds: 18 } });
    expect(created.status).toBe(200);
    const { id, code } = created.body;
    expect(code).toMatch(/^[A-Z0-9]{4,8}$/);

    const tokens = await Promise.all(Array.from({ length: 13 }, () => anon()));
    const look = await call(tokens[0]!, { op: 'lookup', code });
    expect(look.body).toMatchObject({ ok: true, gameId: 'would-you-rather', accepting: true });
    // Everyone joins at the same moment: the CAS loop must keep all 13.
    const joins = await Promise.all(tokens.map((t, i) => call(t, { op: 'join', code, name: `Guest ${i + 1}` })));
    joins.forEach((j) => expect(j.body).toMatchObject({ ok: true, id }));
    expect((await call(tokens[0]!, { op: 'join', code, name: 'Guest 1' })).body.ok).toBe(true); // reconnect
    const dup = await call(await anon(), { op: 'join', code, name: 'guest 2' });
    expect(dup.body.error).toBe('name_taken');

    const hostView = await call(host, undefined, `?op=state&id=${id}`);
    expect(hostView.body.view.players).toHaveLength(13);
    expect(hostView.body.view.role).toBe('host');
    // A stranger can't read the session.
    expect((await call(await anon(), undefined, `?op=state&id=${id}`)).status).toBe(404);

    expect((await call(host, { op: 'host', id, action: { type: 'start' } })).body.view.status).toBe('playing');
    for (let round = 0; round < 3; round++) {
      const acts = await Promise.all(tokens.map((t, i) => call(t, { op: 'act', id, action: { type: 'pick', side: i < 8 ? 'a' : 'b' } })));
      acts.forEach((a) => expect(a.body.ok, JSON.stringify(a.body)).toBe(true));
      const v = (await call(tokens[0]!, undefined, `?op=state&id=${id}`)).body.view;
      expect(v.game.reveal.a).toHaveLength(8);
      await call(host, { op: 'host', id, action: { type: 'skip' } });
    }
    const end = (await call(tokens[0]!, undefined, `?op=state&id=${id}`)).body.view;
    expect(end.status).toBe('finished');
    expect(end.scores[0].score).toBe(300);
    const display = (await call(host, undefined, `?op=state&id=${id}&as=display`)).body.view;
    expect(display.role).toBe('display');

    const hist = await call(host, undefined, '?op=history');
    expect(hist.body.sessions.some((s: any) => s.id === id)).toBe(true);
    const league = await call(host, undefined, '?op=league');
    expect(league.body.rows.some((r: any) => r.name === 'Guest 1')).toBe(true);
    expect(JSON.stringify(league.body)).not.toContain('user_id');
  }, 60_000);
});
