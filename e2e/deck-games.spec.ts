import { expect, test, devices, type Browser, type BrowserContext, type Page } from '@playwright/test';
// @ts-expect-error — plain ESM helper without type declarations
import { STACK_ANON_KEY, STACK_URL } from './stack-keys.mjs';

/**
 * Every deck game, end to end, in real browsers with a full lunch table:
 * a host (control room + big screen), one real phone player who plays through
 * the UI, and 11–12 bot players acting through the same /api/deck endpoint.
 * Set E2E_SCREENSHOTS=dir to capture each screen for review.
 */

const SHOTS = process.env.E2E_SCREENSHOTS;
const ONLY = process.env.E2E_GAMES?.split(',');
const BOTS = 11; // + the phone player = 12 at the table

test.describe.configure({ mode: 'serial' });

type View = { id: string; code: string; status: string; players: { id: string; name: string; team?: string }[]; game: any; me: { id: string } | null; scores: { id: string; score: number }[] };
type Bot = { name: string; token: string; id: string };

let browser: Browser;
let hostCtx: BrowserContext;
let host: Page;
let base = '';

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function anon(): Promise<{ token: string; id: string }> {
  const r = await fetch(`${STACK_URL}/auth/v1/signup`, { method: 'POST', headers: { apikey: STACK_ANON_KEY, 'content-type': 'application/json' }, body: '{}' });
  const b = (await r.json()) as { access_token: string; user: { id: string } };
  return { token: b.access_token, id: b.user.id };
}

async function api(token: string, body?: unknown, query = ''): Promise<any> {
  const r = await fetch(`${base}/api/deck${query}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return r.json();
}

async function hostToken(): Promise<string> {
  return host.evaluate(() => JSON.parse(localStorage.getItem('mbl-auth') ?? '{}').access_token as string);
}

class Table {
  bots: Bot[] = [];
  constructor(public id: string, public code: string, public hostTok: string) {}
  async hostView(): Promise<View> {
    return (await api(this.hostTok, undefined, `?op=state&id=${this.id}`)).view;
  }
  async botView(b: Bot): Promise<View> {
    return (await api(b.token, undefined, `?op=state&id=${this.id}`)).view;
  }
  async act(b: Bot, action: Record<string, unknown>) {
    return api(b.token, { op: 'act', id: this.id, action });
  }
  async hostAct(action: Record<string, unknown>) {
    return api(this.hostTok, { op: 'host', id: this.id, action });
  }
  async skip() {
    return this.hostAct({ type: 'skip' });
  }
  async all(fn: (b: Bot, i: number) => Promise<unknown> | undefined) {
    await Promise.all(this.bots.map((b, i) => fn(b, i)));
  }
}

async function openGame(gameId: string, label: string, bots = BOTS) {
  await host.goto('/host');
  await host.getByTestId(`game-card-${gameId}`).first().click();
  await expect(host.getByTestId('create-session')).toBeVisible();
  await shot(host, `${label}-01-setup`);
  await host.getByTestId('create-session').click();
  await expect(host).toHaveURL(/\/host\/deck\/[0-9a-f-]{36}$/);
  const id = host.url().split('/').at(-1)!;
  const code = (await host.getByTestId('room-code').innerText()).trim();
  const table = new Table(id, code, await hostToken());

  const display = await hostCtx.newPage();
  await display.goto(`/display/deck/${id}`);

  const playerCtx = await browser.newContext({ ...devices['Pixel 7'] });
  const phone = await playerCtx.newPage();
  await phone.goto(`/join?code=${code}`);
  await phone.getByLabel('Your display name').fill('Asha');
  await phone.getByRole('checkbox').check();
  await phone.getByRole('button', { name: 'Join the game' }).click();
  await expect(phone.getByTestId('player-lobby')).toBeVisible();

  const names = ['Ravi', 'Meera', 'Kabir', 'Zoya', 'Arjun', 'Priya', 'Dev', 'Ishaan', 'Tara', 'Nikhil', 'Sana', 'Vikram', 'Leela'];
  table.bots = await Promise.all(
    names.slice(0, bots).map(async (name) => {
      const a = await anon();
      const res = await api(a.token, { op: 'join', code, name });
      expect(res.ok, JSON.stringify(res)).toBe(true);
      return { name, ...a };
    }),
  );
  await expect(host.getByTestId('player-count')).toContainText(`${bots + 1} /`);
  await expect(display.getByTestId('player-count')).toContainText(`${bots + 1} /`);
  await shot(host, `${label}-02-lobby-host`);
  await shot(display, `${label}-02-lobby-display`);
  await shot(phone, `${label}-02-lobby-phone`);
  await host.getByTestId('start-session').click();
  await expect(host.getByTestId('host-controls')).toBeVisible();
  return { table, display, phone, playerCtx };
}

async function finish(label: string, t: Table, display: Page, phone: Page, playerCtx: BrowserContext) {
  for (let i = 0; i < 200 && (await t.hostView()).status !== 'finished'; i++) await t.skip();
  expect((await t.hostView()).status).toBe('finished');
  await expect(phone.getByTestId('my-result')).toBeVisible({ timeout: 20_000 });
  await expect(display.getByTestId('podium')).toBeVisible({ timeout: 20_000 });
  await expect(host.getByTestId('podium')).toBeVisible({ timeout: 20_000 });
  await shot(host, `${label}-90-final-host`);
  await shot(display, `${label}-90-final-display`);
  await shot(phone, `${label}-90-final-phone`);
  await display.close();
  await playerCtx.close();
}

const games = (id: string) => !ONLY || ONLY.includes(id);

test.beforeAll(async ({ browser: b, baseURL }) => {
  browser = b;
  base = baseURL!;
  hostCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  host = await hostCtx.newPage();
  await host.goto('/');
  await shot(host, '00-landing');
  await host.goto('/host');
  await host.getByRole('button', { name: 'Create a host account' }).click();
  await host.getByLabel('Work email').fill(`deck-${Date.now()}@example.test`);
  await host.getByLabel('Password').fill('correct-horse-battery');
  await host.getByRole('button', { name: 'Create account' }).click();
  await expect(host.getByRole('heading', { name: 'Pick today’s game' })).toBeVisible();
  await shot(host, '00-host-dashboard');
});

test.afterAll(async () => {
  await hostCtx?.close();
});

test('Fastest Finger', async () => {
  test.skip(!games('fastest-finger'));
  const { table: t, display, phone, playerCtx } = await openGame('fastest-finger', 'ff');
  await expect(phone.getByTestId('option-0')).toBeVisible();
  const hv = await t.hostView();
  await phone.getByTestId(`option-${hv.game.answerKey}`).click();
  await t.all((b, i) => t.act(b, { type: 'answer', choice: i % 3 === 0 ? hv.game.answerKey : (hv.game.answerKey + 1) % hv.game.options.length }));
  await expect(phone.getByText(/Correct in/)).toBeVisible({ timeout: 15_000 });
  await shot(host, 'ff-03-reveal-host');
  await shot(display, 'ff-03-reveal-display');
  await shot(phone, 'ff-03-reveal-phone');
  expect((await t.hostView()).scores.find((s) => s.score === 100)).toBeTruthy();
  await host.getByTestId('host-skip').click();
  await expect(phone.getByText(/Question 2 of/)).toBeVisible();
  await finish('ff', t, display, phone, playerCtx);
});

test('Last One Standing', async () => {
  test.skip(!games('last-one-standing'));
  const { table: t, display, phone, playerCtx } = await openGame('last-one-standing', 'los');
  const hv = await t.hostView();
  await phone.getByTestId(`option-${hv.game.answerKey}`).click();
  await t.all((b, i) => t.act(b, { type: 'answer', choice: i < 5 ? hv.game.answerKey : (hv.game.answerKey + 1) % hv.game.options.length }));
  await expect(display.getByText(/lost a life/)).toBeVisible({ timeout: 15_000 });
  await shot(display, 'los-03-reveal-display');
  await shot(phone, 'los-03-reveal-phone');
  await finish('los', t, display, phone, playerCtx);
});

test('Two Truths and a Lie', async () => {
  test.skip(!games('two-truths'));
  const { table: t, display, phone, playerCtx } = await openGame('two-truths', 'ttl');
  await t.all((b) => t.act(b, { type: 'submit', statements: [`${b.name} has run a marathon`, `${b.name} speaks four languages`, `${b.name} once met a tiger`], lie: 2 }));
  await shot(display, 'ttl-03-write-display');
  await phone.getByLabel('Statement 1').fill('I learned to ride a bike at 25');
  await phone.getByLabel('Statement 2').fill('I have a twin brother');
  await phone.getByLabel('Statement 3').fill('I can solve a Rubik’s cube');
  await phone.getByRole('radio').nth(1).check();
  await shot(phone, 'ttl-03-write-phone');
  await phone.getByRole('button', { name: 'Lock them in' }).click();
  await expect(phone.getByText(/Which one is the lie|Your statements/)).toBeVisible({ timeout: 15_000 });
  const v = await t.hostView();
  const author = v.game.current.authorId;
  await t.all((b, i) => (b.id === author ? undefined : t.act(b, { type: 'vote', choice: i % 3 })));
  if (!v.game.current.isMe && (await phone.getByTestId('statement-0').isEnabled())) await phone.getByTestId('statement-0').click();
  await shot(phone, 'ttl-04-vote-phone');
  await expect(display.getByText(/fooled/)).toBeVisible({ timeout: 15_000 });
  await shot(display, 'ttl-05-reveal-display');
  await finish('ttl', t, display, phone, playerCtx);
});

test('Would You Rather', async () => {
  test.skip(!games('would-you-rather'));
  const { table: t, display, phone, playerCtx } = await openGame('would-you-rather', 'wyr');
  await phone.getByTestId('side-a').click();
  await t.all((b, i) => t.act(b, { type: 'pick', side: i < 7 ? 'a' : 'b' }));
  await expect(display.getByText(/picked this/).first()).toBeVisible({ timeout: 15_000 });
  await shot(display, 'wyr-03-reveal-display');
  await shot(phone, 'wyr-03-reveal-phone');
  await finish('wyr', t, display, phone, playerCtx);
});

test('Tambola with 13 players', async () => {
  test.skip(!games('tambola'));
  const { table: t, display, phone, playerCtx } = await openGame('tambola', 'tam', 12);
  await expect(phone.getByRole('table', { name: 'Your ticket' })).toBeVisible();
  for (let i = 0; i < 25; i++) await t.skip(); // call 25 numbers quickly
  const hv = await t.hostView();
  // A bot with a genuinely complete Early Five claims it; another tries a bogus Full House.
  let claimed = false;
  for (const b of t.bots) {
    const bv = await t.botView(b);
    const nums = (bv.game.ticket as number[][]).flat().filter((n) => n > 0);
    if (nums.filter((n) => hv.game.called.includes(n)).length >= 5 && !claimed) {
      const r = await t.act(b, { type: 'claim', prize: 'earlyFive' });
      expect(r.ok, JSON.stringify(r)).toBe(true);
      claimed = true;
    }
  }
  expect(claimed).toBe(true);
  await t.act(t.bots[0]!, { type: 'claim', prize: 'fullHouse' });
  await expect(display.getByText(/claimed Early Five/)).toBeVisible({ timeout: 15_000 });
  await phone.getByText('Highlight called numbers').click();
  await shot(phone, 'tam-03-ticket-phone');
  await shot(display, 'tam-03-board-display');
  await shot(host, 'tam-03-board-host');
  await finish('tam', t, display, phone, playerCtx);
});

test('Name Place Animal Thing', async () => {
  test.skip(!games('npat'));
  const { table: t, display, phone, playerCtx } = await openGame('npat', 'npat');
  const hv = await t.hostView();
  const L: string = hv.game.letter;
  const cats: string[] = hv.game.categories;
  await t.all((b, i) => t.act(b, { type: 'sheet', values: Object.fromEntries(cats.map((c) => [c, i % 4 === 0 ? '' : `${L}${c.toLowerCase()}${i % 3}`])) }));
  for (const c of cats) await phone.getByPlaceholder(`${c} starting with ${L}`).fill(`${L}${c.toLowerCase()}x`);
  await shot(phone, 'npat-03-fill-phone');
  await phone.getByRole('button', { name: /STOP/ }).click();
  await expect(display.getByText(/hit STOP/)).toBeVisible({ timeout: 15_000 });
  await shot(display, 'npat-03-fill-display');
  await t.skip(); // → review
  await expect(phone.getByText(/votes knock an answer out/)).toBeVisible({ timeout: 15_000 });
  const rv = await t.hostView();
  const target = rv.game.sheets.find((s: any) => s.name !== 'Asha' && s.answers[0].value);
  await Promise.all(t.bots.slice(0, 7).filter((b) => b.id !== target.id).map((b) => t.act(b, { type: 'reject', target: target.id, category: cats[0], on: true })));
  await shot(phone, 'npat-04-review-phone');
  await shot(host, 'npat-04-review-host');
  await t.skip(); // → result
  await expect(display.getByText(/15 for the only answer/)).toBeVisible({ timeout: 15_000 });
  await shot(display, 'npat-05-result-display');
  await finish('npat', t, display, phone, playerCtx);
});

test('Foodie Map', async () => {
  test.skip(!games('foodie-map'));
  const { table: t, display, phone, playerCtx } = await openGame('foodie-map', 'food');
  const hv = await t.hostView();
  await phone.getByTestId(`tile-${hv.game.answerKey}`).click();
  await shot(phone, 'food-03-pick-phone');
  const codes = ['MH', 'KA', 'TN', 'KL', 'GJ', 'RJ', 'PB', 'WB', 'AS', 'UP', 'DL'];
  await t.all((b, i) => t.act(b, { type: 'pick', state: i < 3 ? hv.game.answerKey : codes[i]! }));
  await expect(phone.getByText(/Spot on/)).toBeVisible({ timeout: 15_000 });
  await shot(display, 'food-04-reveal-display');
  await shot(phone, 'food-04-reveal-phone');
  await finish('food', t, display, phone, playerCtx);
});

test('Draw & Guess', async () => {
  test.skip(!games('draw-guess'));
  const { table: t, display, phone, playerCtx } = await openGame('draw-guess', 'draw');
  for (let turn = 0; turn < 2; turn++) {
    const hv = await t.hostView();
    const drawer = t.bots.find((b) => b.id === hv.game.drawerId);
    if (drawer) {
      await t.act(drawer, { type: 'choose', index: 0 });
      const strokes = [
        { c: 2, w: 1, p: [200, 200, 400, 150, 600, 220, 700, 400, 600, 600, 400, 650, 220, 560, 160, 380, 200, 200] },
        { c: 7, w: 2, p: [380, 300, 420, 300, 460, 340] },
      ];
      await t.act(drawer, { type: 'strokes', strokes });
    } else {
      await phone.getByRole('button').filter({ hasText: /\w/ }).first().waitFor();
      await shot(phone, 'draw-03-choose-phone');
      await phone.locator('main button.h-20').first().click();
      const canvas = phone.getByTestId('draw-canvas');
      const box = (await canvas.boundingBox())!;
      await phone.mouse.move(box.x + 40, box.y + 40);
      await phone.mouse.down();
      for (let k = 0; k < 12; k++) await phone.mouse.move(box.x + 40 + k * 18, box.y + 40 + Math.sin(k) * 30);
      await phone.mouse.up();
      await phone.waitForTimeout(1200);
    }
    const word = (await t.hostView()).game.word as string;
    await expect(display.getByTestId('draw-canvas')).toBeVisible();
    await shot(display, `draw-04-turn${turn}-display`);
    await shot(phone, `draw-04-turn${turn}-phone`);
    if (drawer) {
      await phone.getByTestId('guess-input').fill('banana boat');
      await phone.getByTestId('guess-input').press('Enter');
      await phone.getByTestId('guess-input').fill(word);
      await phone.getByTestId('guess-input').press('Enter');
      await expect(phone.getByText(/You got it/)).toBeVisible({ timeout: 10_000 });
    }
    await Promise.all(t.bots.filter((b) => b !== drawer).slice(0, 6).map((b) => t.act(b, { type: 'guess', text: word })));
    await shot(host, `draw-05-turn${turn}-host`);
    await t.skip();
    if ((await t.hostView()).game?.phase === 'reveal') await t.skip();
  }
  await finish('draw', t, display, phone, playerCtx);
});

test('Mafia', async () => {
  test.skip(!games('mafia'));
  const { table: t, display, phone, playerCtx } = await openGame('mafia', 'mafia');
  await expect(phone.getByText('Your role')).toBeVisible();
  await shot(phone, 'mafia-03-role-phone');
  await shot(display, 'mafia-03-roles-display');
  await t.skip(); // → night
  const hv = await t.hostView();
  const role = (id: string) => hv.game.players.find((p: any) => p.id === id).role;
  const townBot = t.bots.find((b) => role(b.id) === 'villager')!;
  await t.all((b) => {
    const r = role(b.id);
    if (r === 'mafia') return t.act(b, { type: 'kill', target: townBot.id });
    if (r === 'detective') return t.act(b, { type: 'inspect', target: t.bots.find((x) => x.id !== b.id)!.id });
    return undefined;
  });
  await shot(phone, 'mafia-04-night-phone');
  await shot(host, 'mafia-04-night-host');
  await t.skip(); // night → dawn
  await expect(display.getByText(/eliminated in the night|Doctor saved|quiet night/)).toBeVisible({ timeout: 15_000 });
  await shot(display, 'mafia-05-dawn-display');
  await t.skip(); // → discuss
  await t.skip(); // → vote
  const alive = (await t.hostView()).game.players.filter((p: any) => p.alive);
  const suspect = alive.find((p: any) => p.role === 'mafia');
  await t.all((b) => (alive.some((p: any) => p.id === b.id) && b.id !== suspect.id ? t.act(b, { type: 'vote', target: suspect.id }) : undefined));
  await shot(phone, 'mafia-06-vote-phone');
  if ((await t.hostView()).game.phase === 'vote') await t.skip(); // the phone player abstained
  await expect(display.getByText(/voted out/)).toBeVisible({ timeout: 15_000 });
  await shot(display, 'mafia-07-verdict-display');
  await t.hostAct({ type: 'end' });
  await finish('mafia', t, display, phone, playerCtx);
});

test('Spy Grid', async () => {
  test.skip(!games('spy-grid'));
  const { table: t, display, phone, playerCtx } = await openGame('spy-grid', 'spy');
  const hv = await t.hostView();
  const team: 'red' | 'blue' = hv.game.turn;
  const smId = hv.game.spymasters[`${team}Id`];
  const sm = t.bots.find((b) => b.id === smId);
  if (sm) await t.act(sm, { type: 'clue', word: 'LUNCHBREAK', count: 2 });
  else {
    await phone.getByLabel('Clue word').fill('LUNCHBREAK');
    await phone.getByRole('button', { name: 'Send clue' }).click();
  }
  await expect(display.getByText('LUNCHBREAK', { exact: true })).toBeVisible({ timeout: 15_000 });
  const key = hv.game.cards.map((c: any) => c.color);
  const target = key.indexOf(team);
  const ops = t.bots.filter((b) => hv.players.find((p) => p.id === b.id)?.team === team && b.id !== smId);
  await Promise.all(ops.map((b) => t.act(b, { type: 'vote', target })));
  await shot(display, 'spy-03-guess-display');
  await shot(host, 'spy-03-guess-host');
  await shot(phone, 'spy-03-guess-phone');
  expect((await t.hostView()).game.cards[target].revealed).toBe(true);
  // Reveal the assassin to end it.
  const v2 = await t.hostView();
  if (v2.status !== 'finished') {
    const turn = v2.game.turn;
    const sm2 = t.bots.find((b) => b.id === v2.game.spymasters[`${turn}Id`]);
    if (v2.game.phase === 'clue' && sm2) await t.act(sm2, { type: 'clue', word: 'TEATIME', count: 1 });
    const v3 = await t.hostView();
    if (v3.game.phase === 'guess') {
      const ops2 = t.bots.filter((b) => v3.players.find((p) => p.id === b.id)?.team === v3.game.turn && b.id !== v3.game.spymasters[`${v3.game.turn}Id`]);
      await Promise.all(ops2.map((b) => t.act(b, { type: 'vote', target: key.indexOf('assassin') })));
    }
  }
  await finish('spy', t, display, phone, playerCtx);
});

test('Map Drop', async () => {
  test.skip(!games('map-drop'));
  const { table: t, display, phone, playerCtx } = await openGame('map-drop', 'map');
  const map = phone.getByTestId('map');
  const box = (await map.boundingBox())!;
  await phone.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.45);
  await phone.getByTestId('lock-pin').click();
  await shot(phone, 'map-03-pin-phone');
  const hv = await t.hostView();
  await t.all((b, i) => t.act(b, { type: 'drop', lat: hv.game.answer.lat + (i - 5) * 1.5, lon: hv.game.answer.lon + (i % 4) * 2 }));
  await expect(phone.getByText(/km away/)).toBeVisible({ timeout: 15_000 });
  await shot(display, 'map-04-reveal-display');
  await shot(phone, 'map-04-reveal-phone');
  await finish('map', t, display, phone, playerCtx);
});

test('Lunch League shows everyone across games', async () => {
  await host.goto('/league');
  await expect(host.getByTestId('league')).toBeVisible();
  await expect(host.getByTestId('league')).toContainText('Ravi');
  await shot(host, '99-league');
});
