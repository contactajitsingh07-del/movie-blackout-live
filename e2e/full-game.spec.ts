import { readFileSync } from 'node:fs';
import { expect, test, devices, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * The full event, end to end, in real browsers:
 *   host signs up → creates a 3-question game (2 from the bank + 1 new, with an
 *   uploaded image) → edits a question → previews → opens the lobby →
 *   15 players join (one on a phone, one keyboard-only, one with images blocked)
 *   → host starts → players answer differently → the server deadline closes
 *   question 1 → reveal + scores → questions 2–3 → results + CSV export.
 */

const PLAYERS = 15;
const SHOTS = process.env.E2E_SCREENSHOTS;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}
const TIMER = Number(process.env.E2E_TIMER ?? 10); // seconds (10 is the minimum allowed)

test.describe.configure({ mode: 'serial' });

let browser: Browser;
let hostCtx: BrowserContext;
let host: Page;
let gameId: string;
let roomCode: string;
const players: { ctx: BrowserContext; page: Page; name: string }[] = [];

test.beforeAll(async ({ browser: b }) => {
  browser = b;
  hostCtx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  host = await hostCtx.newPage();
});

test.afterAll(async () => {
  for (const p of players) await p.ctx.close();
  await hostCtx?.close();
});

test('host signs up and creates a game from the question bank', async () => {
  await host.goto('/');
  await host.waitForTimeout(1800);
  await shot(host, '00-landing');
  await host.goto('/host');
  await shot(host, '01-host-login');
  await host.getByRole('button', { name: 'Create a host account' }).click();
  await host.getByLabel('Work email').fill(`host-${Date.now()}@example.test`);
  await host.getByLabel('Password').fill('correct-horse-battery');
  await host.getByRole('button', { name: 'Create account' }).click();
  await expect(host.getByRole('heading', { name: 'Pick today’s game' })).toBeVisible();

  await host.getByRole('link', { name: 'New Movie Blackout' }).click();
  await expect(host.getByRole('heading', { name: 'New game' })).toBeVisible();
  await shot(host, '02-new-game');
  await host.getByLabel('Game title').fill('E2E Blackout');
  await host.getByLabel('Seconds per question').fill(String(TIMER));
  // Default selection is all 20 built-in cases; keep the first two.
  await expect(host.getByText('20 selected')).toBeVisible();
  await host.getByRole('button', { name: 'Clear shown' }).click();
  await host.getByRole('checkbox').nth(0).check();
  await host.getByRole('checkbox').nth(1).check();
  await expect(host.getByText('2 selected')).toBeVisible();
  await host.getByRole('button', { name: 'Create draft' }).click();

  await expect(host).toHaveURL(/\/host\/games\/[0-9a-f-]+\/edit$/);
  gameId = host.url().split('/').at(-2)!;
  await expect(host.getByTestId('question-row')).toHaveCount(2);
  await expect(host.getByTestId('question-row').first()).toContainText('The Matrix');
  await shot(host, '03-editor');
});

test('host edits a question, adds a new one with an uploaded image, and previews', async () => {
  // Edit question 1's hint.
  await host.getByRole('button', { name: 'Edit question 1' }).click();
  const dialog = host.getByRole('dialog');
  await dialog.getByLabel('Hint', { exact: true }).fill('Think about colour-coded medicine.');
  await dialog.getByRole('button', { name: 'Save question' }).click();
  await expect(host.getByText('Question saved')).toBeVisible();

  // Add a brand-new question.
  await host.getByRole('button', { name: 'New question' }).click();
  const d = host.getByRole('dialog');
  await d.getByLabel('Movie title (the answer)').fill('Inception');
  await d.getByLabel('Accepted variants').fill('Inception (2010)');
  await d.getByLabel('Test an answer').fill('inception');
  await expect(d.getByText(/Accepted \(matches/)).toBeVisible();
  await d.getByRole('radio', { name: 'Hollywood' }).click();
  await d.getByLabel('Meme format').fill('Is This a Pigeon?');
  await d.getByLabel('Clue 1 text').fill('Plant one idea and make it feel like your own.');
  await d.getByLabel('Clue 2 text').fill('Every level down, time runs slower.');
  await d.getByLabel('Clue 3 text').fill('A spinning top decides what is real.');
  // Upload an image through the server-validated endpoint.
  await d.getByRole('tab', { name: 'Upload' }).click();
  await d.locator('#meme-upload').setInputFiles('public/assets/memes/case-04.webp');
  await expect(host.getByText('Image uploaded')).toBeVisible();
  await expect(d.getByTestId('meme-image').first()).toHaveAttribute('data-status', 'loaded');
  await shot(host, '04-question-editor');
  await d.getByLabel('Image description (alt text)').fill('Four glowing brains in a row.');
  await d.getByRole('button', { name: 'Save question' }).click();
  await expect(host.getByText('Question added')).toBeVisible();
  await expect(host.getByTestId('question-row')).toHaveCount(3);
  await expect(host.getByText('All 3 questions are ready.')).toBeVisible();

  // Preview the player experience.
  await host.getByRole('button', { name: 'Preview game' }).click();
  const p = host.getByTestId('preview');
  await expect(p.getByText('QUESTION 01 / 03')).toBeVisible();
  await expect(p.getByTestId('industry-badge')).toHaveText(/Hollywood/i);
  await expect(p.getByTestId('meme-image')).toHaveAttribute('data-status', 'loaded');
  await p.getByRole('button', { name: 'Reveal answer' }).click();
  await expect(p.getByText('The Matrix')).toBeVisible();
  await p.getByRole('button', { name: 'Next' }).click();
  await p.getByRole('button', { name: 'Next' }).click();
  await expect(p.getByText('QUESTION 03 / 03')).toBeVisible();
  await expect(p.getByText('A spinning top decides what is real.')).toBeVisible();
  await shot(host, '05-preview');
  await host.keyboard.press('Escape');

  await host.getByRole('button', { name: 'Open lobby' }).click();
  await expect(host).toHaveURL(new RegExp(`/host/games/${gameId}/lobby$`));
  roomCode = (await host.getByTestId('room-code').innerText()).trim();
  expect(roomCode).toMatch(/^[A-Z2-9]{6}$/);
});

async function joinAs(page: Page, name: string, opts: { keyboard?: boolean } = {}) {
  await page.goto(`/join?code=${roomCode}`);
  await expect(page.getByRole('heading', { name: 'E2E Blackout' })).toBeVisible();
  if (opts.keyboard) {
    await page.getByLabel('Your display name').focus();
    await page.keyboard.type(name);
    await page.keyboard.press('Tab'); // rules checkbox
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
  } else {
    await page.getByLabel('Your display name').fill(name);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Join the game' }).click();
  }
  await expect(page).toHaveURL(/\/play\/[0-9a-f-]+$/);
  await expect(page.getByText('Waiting for the host to start')).toBeVisible();
}

test(`${PLAYERS} players join (phone, keyboard-only and image-blocked players included)`, async () => {
  for (let i = 0; i < PLAYERS; i++) {
    const phone = i === 0;
    const ctx = await browser.newContext(phone ? { ...devices['Pixel 7'] } : { viewport: { width: 1100, height: 850 } });
    const page = await ctx.newPage();
    if (i === 2) {
      // Simulate a broken image host for this player.
      await page.route('**/assets/memes/**', (r) => r.abort());
    }
    players.push({ ctx, page, name: `Player ${String(i + 1).padStart(2, '0')}` });
  }
  // Join in parallel batches, like a real room filling up.
  for (let i = 0; i < PLAYERS; i += 5) {
    await Promise.all(players.slice(i, i + 5).map((p, j) => joinAs(p.page, p.name, { keyboard: i + j === 1 })));
  }

  // Duplicate name is rejected.
  const dupCtx = await browser.newContext();
  const dup = await dupCtx.newPage();
  await dup.goto(`/join?code=${roomCode}`);
  await dup.getByLabel('Your display name').fill('player 01');
  await dup.getByRole('checkbox').check();
  await dup.getByRole('button', { name: 'Join the game' }).click();
  await expect(dup.getByText('Someone in this room already uses that name')).toBeVisible();
  await dupCtx.close();

  // Invalid room code shows a designed error.
  const badCtx = await browser.newContext();
  const bad = await badCtx.newPage();
  await bad.goto('/join?code=ZZZZZ9');
  await expect(bad.getByTestId('join-error')).toContainText('No open room uses that code');
  await badCtx.close();

  await expect(host.getByTestId('player-count')).toContainText(String(PLAYERS));
  await expect(host.getByTestId('lobby-players').getByRole('listitem')).toHaveCount(PLAYERS);
  await shot(host, '06-lobby');
  await shot(players[3]!.page, '07-player-waiting');
});

function answerFor(i: number, correct: string, wrong: string) {
  return i % 3 === 2 ? wrong : correct;
}

async function submitAll(round: number, correct: string[], wrong: string) {
  await Promise.all(
    players.map(async ({ page }, i) => {
      await expect(page.getByText(`QUESTION 0${round} / 03`)).toBeVisible();
      const input = page.getByTestId('answer-input');
      await input.fill(answerFor(i, correct[i % correct.length]!, wrong));
      await input.press('Enter');
      await expect(page.getByTestId('answer-status')).toContainText(/Sent/);
    }),
  );
}

test('host starts; everyone sees the same question; the server deadline closes it', async () => {
  await host.getByTestId('start-game').click();
  await host.getByRole('button', { name: 'Start now' }).click();
  await expect(host).toHaveURL(new RegExp(`/host/games/${gameId}/control$`));
  await expect(host.getByTestId('control-counter')).toHaveText('QUESTION 01 / 03');
  await expect(host.getByTestId('answer-key')).toHaveText('The Matrix');

  for (const { page } of players) {
    await expect(page.getByText('QUESTION 01 / 03')).toBeVisible();
    await expect(page.getByTestId('industry-badge')).toHaveText(/Hollywood/i);
    // The answer must not be anywhere on a player's page before the reveal.
    expect(await page.content()).not.toContain('The Matrix');
  }
  // Image fallback: the blocked player still has clues and the input.
  const blocked = players[2]!.page;
  await expect(blocked.getByTestId('meme-image')).toHaveAttribute('data-status', 'error');
  await expect(blocked.getByRole('button', { name: 'Retry image' })).toBeVisible();
  await expect(blocked.getByText('The Two-Button Meme').first()).toBeVisible();
  // Phone layout: the answer box is on screen without scrolling.
  await expect(players[0]!.page.getByTestId('answer-input')).toBeInViewport();
  await shot(players[0]!.page, '09-player-question-phone');
  await shot(players[3]!.page, '08-player-question-desktop');
  await shot(blocked, '10-image-fallback');

  await submitAll(1, ['matrix', 'The Matrix', 'the  MATRIX!'], 'Inception');
  await expect(host.getByTestId('submission-count')).toHaveText(`${PLAYERS}/${PLAYERS}`);
  await shot(host, '11-control-open');
  await shot(players[5]!.page, '12-player-submitted');

  // A refresh mid-question keeps the submission.
  const refresher = players[4]!.page;
  await refresher.reload();
  await expect(refresher.getByTestId('answer-status')).toContainText('Sent');

  // Nobody advances anything: the server-side deadline closes the round.
  await expect(players[0]!.page.getByTestId('reveal')).toContainText('The Matrix', { timeout: (TIMER + 15) * 1000 });
  for (const [i, { page }] of players.entries()) {
    await expect(page.getByTestId('verdict')).toContainText(i % 3 === 2 ? 'Not this time' : 'You got it. +100 points');
  }
  // Late submission is impossible — the input is gone after the reveal.
  await expect(players[1]!.page.getByTestId('answer-input')).toHaveCount(0);
  await expect(host.getByTestId('round-status')).toHaveText('Answer revealed');
  const lb = host.getByTestId('leaderboard-row');
  await expect(lb).toHaveCount(PLAYERS);
  await expect(lb.first()).toContainText('100');
  await shot(host, '13-control-revealed');
  await shot(players[0]!.page, '14-reveal-phone');
  await shot(players[3]!.page, '15-reveal-desktop');
});

test('host runs questions 2 and 3 and finishes; results and CSV export are correct', async () => {
  // Question 2: host closes answers early once everyone has answered.
  await host.getByTestId('next-question').click();
  await expect(host.getByTestId('control-counter')).toHaveText('QUESTION 02 / 03');
  await submitAll(2, ['Devil Wears Prada'], 'Sholay');
  await expect(host.getByTestId('submission-count')).toHaveText(`${PLAYERS}/${PLAYERS}`);
  await host.getByRole('button', { name: 'Close answers' }).click();
  await expect(players[0]!.page.getByTestId('reveal')).toContainText('The Devil Wears Prada');

  // Award one explanation bonus.
  await host.getByRole('button', { name: 'Award explanation bonus to Player 01' }).click();
  await expect(host.getByRole('button', { name: 'Explanation bonus awarded to Player 01' })).toBeVisible();

  // Question 3: the new, uploaded-image question.
  await host.getByTestId('next-question').click();
  await expect(host.getByTestId('control-counter')).toHaveText('QUESTION 03 / 03');
  await submitAll(3, ['Inception', 'inception (2010)'], 'Tenet');
  await host.getByRole('button', { name: 'Close answers' }).click();
  await expect(players[0]!.page.getByTestId('reveal')).toContainText('Inception');
  await host.getByRole('button', { name: 'Finish and show results' }).click();

  // Everyone lands on the results.
  await expect(host).toHaveURL(new RegExp(`/results/${gameId}$`));
  for (const { page } of players) await expect(page).toHaveURL(new RegExp(`/results/${gameId}$`), { timeout: 30_000 });

  await expect(host.getByTestId('winner')).toContainText('Player 01 takes it');
  const rows = host.getByTestId('results-table').locator('tbody tr');
  await expect(rows).toHaveCount(PLAYERS);
  await expect(rows.first()).toContainText('320'); // 3 × 100 + 20 bonus
  await expect(host.getByTestId('podium')).toBeVisible();
  await host.waitForTimeout(2500);
  await shot(host, '16-results-host');
  await players[3]!.page.waitForTimeout(500);
  await shot(players[3]!.page, '17-results-player');

  const me = players[2]!.page;
  await expect(me.getByTestId('my-summary')).toContainText('0 of 3');

  const [download] = await Promise.all([host.waitForEvent('download'), host.getByTestId('export-csv').click()]);
  const csv = readFileSync((await download.path())!, 'utf8').replace(/^\uFEFF/, '');
  const lines = csv.trim().split(/\r\n/);
  expect(lines).toHaveLength(PLAYERS + 1);
  expect(lines[0]).toContain('Rank,Player,Total score,Correct');
  expect(lines[0]).toContain('Q01,Q02,Q03');
  expect(lines[1]).toMatch(/^1,Player 01,320,3,0,0,100,/);
  expect(csv).not.toMatch(/eyJ|access_token|participant_id/); // no tokens or internal ids
});
