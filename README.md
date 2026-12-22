# Upland Game Deck (formerly Movie Blackout Live)

A real-time, multiplayer Hollywood + Bollywood meme-decoding game for team events. A host runs the room from a laptop and screen-shares an audience view; players join on their phones with a room code, no account needed. Each case shows a meme and three layered clues; everyone answers the same question against the same server-controlled clock.

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS v4, Radix primitives (shadcn-style), Framer Motion, TanStack Query, React Hook Form + Zod, dnd-kit, Lucide.
- **Backend:** Supabase: Postgres (all game logic in transactional SQL functions), Auth (email hosts + anonymous players), Realtime (change signals), Storage (uploaded memes).
- **Hosting:** Vercel (static SPA + one Node function for image uploads).

---

## 0. Upland Game Deck (the platform)

The home page has 13 games. A host picks a game, opens a lobby, and players join on their phones with a room code. Movie Blackout and Rebus Puzzles share the same timer, scoring rules, and rankings. Movie Blackout has 20 built-in questions and Rebus Puzzles has 30.

| Game | Players | Notes |
|---|---|---|
| Movie Blackout | 1–30 | Decode movie titles from memes and clues |
| Rebus Puzzles | 1–30 | Read familiar phrases from 30 picture and word arrangements |
| Fastest Finger, Last One Standing | 1–20 | Built-in quiz packs (Diwali, Bollywood, cricket, world, food) or host-written questions |
| Two Truths and a Lie | 3–16 | |
| Would You Rather | 2–30 | Built-in or host-written dilemmas |
| Tambola | 1–40 | Auto tickets, timed calls, validated claims, 3-strike rule |
| Name Place Animal Thing | 2–16 | Peer review with host overrule |
| Foodie Map | 1–30 | India tile map (no borders drawn) |
| Draw & Guess | 2–16 | Live strokes over Supabase broadcast, saved server-side |
| Mafia | 5–16 | Mafia/Doctor/Detective; stalemate rule ends idle tables |
| Spy Grid | 4–16 | Two teams; idle rule ends abandoned games |
| Map Drop | 1–30 | Coastline-only world map |

**How it works.** Movie Blackout and Rebus Puzzles use the Supabase game engine described below. The other 11 games use TypeScript reducers in `server/deck/games/`. Their session state lives in `deck_sessions` and is saved with atomic compare-and-swap (`deck_save`). The `api/deck.ts` Vercel function sends each client a view filtered for its role. Built-in content for those games lives in `server/deck/content/`.

**Deploying Rebus Puzzles.** Run `supabase db push` before redeploying the frontend. The migrations install the 30 built-in rebus questions. Hosts can edit the answer, accepted variants, hint, and puzzle image from the draft editor.

**Deploying the platform update.** No new environment variables. Apply the new migration (`supabase db push`, or paste `supabase/migrations/20261031000100_deck.sql` into the SQL editor), then redeploy. Optional: `VITE_BRAND_NAME`, `VITE_BRAND_SHORT`, `VITE_BRAND_TAGLINE` change the branding.

**Routes.** `/` catalog · `/games/:id` game info · `/host` dashboard · `/host/deck/new/:id` setup · `/host/deck/:id` lobby/control/results · `/display/deck/:id` big screen · `/play/deck/:id` phone · `/join` (works for every game) · `/league` Lunch League across all games.

**Tests.** `npm run test:unit` (engine + all 11 games, including views at every phase), `npm run test:db`, `npm run test:api` (needs the local stack), and `npx playwright test e2e/deck-games.spec.ts` (every game with a 12–13 player table, one real phone plus bots).

## 1. Architecture

```
 Phones / laptops (React SPA on Vercel)
   │  supabase-js: RPC over HTTPS  ──────────────►  PostgREST ─► Postgres functions (SECURITY DEFINER)
   │  Realtime: INSERTs on game_events  ◄──────────  Supabase Realtime (answer-free signals only)
   │  POST /api/upload-image  ─► Vercel function ─► Supabase Storage (service role, server-side only)
```

**The database is the game server.** Every state transition (join, start, submit, close, score, pause, resume, reveal, advance, end) is a `SECURITY DEFINER` Postgres function that checks the caller's identity, room membership, game status and the round deadline, inside one transaction with row locks. Nothing authoritative lives in browser state, Vercel memory or a websocket process.

| Concern | How it's handled |
|---|---|
| **Authoritative timer** | Each round stores `ends_at`. Clients derive the countdown from it, using a clock offset estimated from `server_now` in every response. `submit_answer` compares `clock_timestamp()` to `ends_at` on the server, so a wrong client clock can't sneak in a late answer. |
| **Closing rounds** | The first state read after the deadline (any player or the host) runs `private.tick()`, which locks the game row and closes + scores the round. Concurrent callers serialize on the lock; only one closes it. Rounds close even if the host disconnects. |
| **Exactly-once scoring** | `score_ledger` has a unique index on `(round_id, participant_id, kind)`; `rounds.scored_at` is set in the same transaction. Replays, double closes and concurrent reads can't pay twice. |
| **Submissions vs. close race** | Submissions take `FOR SHARE` on the round row; closing takes `FOR NO KEY UPDATE`. A close waits for in-flight submissions and scores them; later ones see the round closed. (Tested with 15 concurrent players.) |
| **Double "Next" clicks** | `host_advance(game, expected_position)` only advances if the game is still on that position. |
| **Pause / resume** | Pause stores `remaining_ms`; resume sets `ends_at = now + remaining_ms`. Submissions are rejected while paused. |
| **Answer secrecy** | Players can't `SELECT` `game_questions`, `question_bank`, `submissions`, `rounds` or `score_ledger` (RLS + revoked grants). They only get `get_game_state()`, which omits title, aliases, hint and explanation until the round is revealed. Realtime events carry no private data; they only tell clients to re-fetch. |
| **Locked config** | A trigger rejects any change to a started game's questions, order, answers or scoring; RLS stops settings updates once the game leaves draft/lobby. Live games use immutable per-game question snapshots, so editing the bank never changes a running game. |
| **Identity** | Players use Supabase anonymous sessions (persisted by supabase-js), so a refresh or reconnect maps back to the same `participants` row and points. Display names are not identifiers. |
| **Rate limits** | Postgres fixed-window counters: joins per session and per IP, failed room-code guesses (12 per 10 min), lookups, submissions (40/min) and diagnostics. Room codes are 6 characters from a 31-symbol alphabet (~887 million combinations), generated with `gen_random_bytes`. |
| **Realtime fallback** | If the websocket is blocked, clients poll every 2 s (6 s when Realtime is live), and always refetch just after a deadline. The e2e suite runs with Realtime deliberately absent to prove the fallback works. |

### Data model (Postgres)

`profiles`, `question_bank` (built-in seed rows have `owner_id = null`), `games` (status, settings snapshot, room code, current position/round), `game_questions` (frozen per-game snapshots), `participants`, `rounds` (`ends_at`, `remaining_ms`, `scored_at`), `submissions` (one per participant per round, server timestamps, response time, correctness), `hint_uses`, `score_ledger` (every point has a reason), `audit_log`, `game_events` (Realtime signal table), plus private `rate_limits`, `client_diagnostics`, `app_settings`.

Key constraints: unique active room code (partial index), unique `(game_id, position)` (deferrable), unique `(game_id, user_id)` participants, unique active display name per game (case-insensitive), unique `(round_id, participant_id)` submissions, unique automatic ledger awards, and check constraints for clues, image config, settings and point ranges.

---

## 2. Project layout

```
api/upload-image.ts          Vercel function → server/upload-handler.ts
server/                      Upload auth + magic-byte/dimension validation (no client trust)
public/assets/memes/         20 meme images extracted from the deck (case-01…20.webp)
scripts/
  extract_memes.py           Re-extract images from the .pptx into separate WebP files
  generate-seed.mjs          supabase/seed/questions.json → supabase/seed.sql
  apply-migrations.mjs       Apply migrations (+ optional seed) to any Postgres URL
  local-stack.mjs            Docker-free Supabase-compatible stack (Auth + PostgREST)
src/
  pages/                     Landing, Join, Play, Display, Results, host/{HostHome, NewGame, EditGame, Lobby, Control}
  components/game|host|ui    Question stage, countdown, leaderboard, podium, editor, settings…
  hooks/useGameSync.ts       Realtime + polling + server clock offset
  lib/                       api (typed RPCs), normalize (mirrors SQL), validation (Zod), csv, time, scoring
  data/meme-manifest.json    Asset manifest: id, path, alt text, question slug, size, attribution
supabase/
  migrations/                Schema, helpers, engine, RPCs, RLS/grants/realtime/storage
  seed/questions.json        The 20 cases (source of truth for the seed)
  seed.sql                   Generated seed
  config.toml                Supabase CLI config (anonymous sign-ins on)
  tests/supabase_stub.sql    Auth emulation for plain-Postgres tests
tests/unit                   Unit + component tests (Vitest, jsdom)
tests/db                     Integration + concurrency tests against real Postgres
e2e/                         Playwright: full game with 15 browser players
```

Routes: `/`, `/host`, `/host/games/new`, `/host/games/:id/edit`, `/host/games/:id/lobby`, `/host/games/:id/control`, `/join` (also `/join?code=…` and `/join/:code`), `/play/:id`, `/results/:id`, `/display/:id`.

---

## 3. Environment variables

Copy `.env.example` to `.env`.

| Variable | Where | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | client + Vercel | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | client + Vercel | Publishable (anon) key. Safe to expose: RLS and RPC checks guard data. `VITE_SUPABASE_ANON_KEY` also works. |
| `VITE_PUBLIC_APP_URL` | optional | Origin used in join links and QR codes (defaults to the current origin) |
| `SUPABASE_URL` | **server only** | Project URL for the upload function |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | Used only by `api/upload-image.ts` to write to Storage. Never prefix with `VITE_`. |
| `TEST_ADMIN_DATABASE_URL` | tests | Superuser URL; DB tests create and drop a throwaway database |

---

## 4. Supabase setup (production)

1. **Create a project** at supabase.com (Postgres 15+).
2. **Auth → Sign In / Providers:** enable **Email** (for hosts) and **Allow anonymous sign-ins** (for players). Decide whether hosts must confirm their email; if confirmations are on, new hosts get a confirmation email before they can sign in.
3. **Auth → Rate Limits:** raise **anonymous sign-ins** from the default (30/hour per IP) to at least a few hundred. Office networks put every player behind one public IP, and the default would block the 31st join in an hour.
4. **Apply the migrations:**
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push            # applies supabase/migrations/*
   psql "$SUPABASE_DB_URL" -f supabase/seed.sql   # or paste seed.sql into the SQL editor
   ```
   No CLI? Paste the five files in `supabase/migrations/` into the SQL editor in order, then `supabase/seed.sql`.
5. **Verify:** Database → Publications → `supabase_realtime` includes `game_events`; Storage has a public `meme-images` bucket (2 MB, PNG/JPEG/WebP). Both are created by the last migration.
6. **Optional retention:** enable the `pg_cron` extension and re-run the last migration, or schedule it yourself:
   ```sql
   select cron.schedule('movie-blackout-retention', '17 3 * * *', 'select private.purge_expired()');
   update private.app_settings set value = '30' where key = 'retention_days';  -- default 90
   ```

## 5. Deploy to Vercel

1. Push the repo to GitHub and **import it in Vercel** (framework: Vite; build `npm run build`; output `dist`, already set in `vercel.json`).
2. **Environment variables** (Production + Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, optionally `VITE_PUBLIC_APP_URL`.
3. Deploy. `vercel.json` rewrites deep links (`/play/…`, `/host/games/…`) to `index.html`, caches meme assets and sets security headers.
4. In Supabase **Auth → URL Configuration**, set the Site URL to the Vercel domain.
5. **Rehearse:** create a game, join from 15 devices or browser profiles, play a round, refresh a phone mid-question (points and answer persist), then finish and export the CSV.

---

## 6. Local development

**Option A: Supabase CLI (Docker)**
```bash
npm install
npx supabase start          # applies migrations + seed, anonymous sign-ins on (supabase/config.toml)
cp .env.example .env        # fill VITE_SUPABASE_URL/KEY + SUPABASE_URL/SERVICE_ROLE_KEY from `supabase status`
npm run dev                 # http://localhost:5173 (includes /api/upload-image)
```

**Option B: no Docker.** You need a local Postgres superuser plus two release binaries: [Supabase Auth](https://github.com/supabase/auth/releases) (`auth-vX-x86.tar.gz`, tested with v2.180.0) and [PostgREST](https://github.com/PostgREST/postgrest/releases) (tested with v12.2.3).
```bash
PG_ADMIN_URL=postgres://postgres:postgres@localhost:5432/postgres \
GOTRUE_BIN=/path/auth GOTRUE_MIGRATIONS=/path/migrations POSTGREST_BIN=/path/postgrest \
npm run stack               # gateway on http://localhost:54321, keys in e2e/.stack/env.json
```
Option B has no Realtime (the app polls) and keeps Storage in memory. Use it for tests and quick runs, not for anything you want to keep.

**Content tools**
```bash
npm run assets:extract -- path/to/Movie_Blackout_with_Meme_Images.pptx   # re-extract the 20 images
npm run seed:generate                                                     # after editing supabase/seed/questions.json
```

---

## 7. Testing

```bash
npm run lint && npm run typecheck
npm run test:unit                      # 61 tests
TEST_ADMIN_DATABASE_URL=postgres://… npm run test:db   # 35 tests, real Postgres
GOTRUE_BIN=… GOTRUE_MIGRATIONS=… POSTGREST_BIN=… PG_ADMIN_URL=… npm run test:e2e
```

| Suite | What it covers |
|---|---|
| **Unit** (`tests/unit`) | Answer normalization and aliases (no fuzzy matches between different films), hint penalty, speed-bonus formula, tie-breaking, timer/offset maths, question/settings/industry validation, JSON import/export, CSV escaping and formula-injection safety, seed dataset integrity (20 cases, 10/10 split, images exist, no answer in alt text or file names), upload sniffing/size/dimension checks and upload authorization, and components: image fallback with retry + diagnostics, countdown accessibility and warning state, no answer in the DOM before reveal, leaderboard highlighting. |
| **DB integration** (`tests/db`) | Runs the real migrations on Postgres and calls the RPCs exactly as PostgREST does (role + JWT claims). Game creation, host authorization and IDOR (other hosts get `game_not_found`), RLS denies players answer keys and score tables, config lock after start, question validation and reorder/duplicate/delete, joining (lobby/rules/name rules/duplicates/max players/late join/reconnect/removed players/code-guessing rate limit/min players), the answer-free question payload, scoring (correct, alias, wrong, hint, none, answer changes, locked answers, speed bonus), pause/resume, real 10 s deadline close without the host, manual reveal, auto-advance, ending early (open round voided), explanation bonus, audited corrections, tie-breaks, streaks, category accuracy, and SQL ⇄ TypeScript normalization parity. |
| **Concurrency** (`tests/db/concurrency.test.ts`) | 15 players submitting at once, 17 simultaneous reads at the deadline (one close, one score, identical leaderboards), submissions racing a close (each one either scored or rejected, never lost), late submissions rejected, 10× replayed submissions, 5 simultaneous "Next" clicks (exactly one advance), refresh + host disconnect + rejoin. |
| **E2E** (`e2e/full-game.spec.ts`) | Host signs up → creates a game → edits a question → adds a question with an **uploaded** image → previews → opens the lobby; **15 browser contexts join** (one Pixel 7 phone, one keyboard-only, one with meme images blocked), duplicate-name and bad-code errors; host starts; everyone sees question 1 with no answer in the page; image fallback works; answers submitted; a player refreshes; the **server deadline** closes and reveals; verdicts and leaderboard update; questions 2–3 with early close and an explanation bonus; results, podium and **CSV export** verified. |

Latest local run: lint ✔, typecheck ✔, unit 61/61, DB 35/35 (three consecutive runs), E2E 5/5 (two consecutive runs), production build ✔.

---

## 8. Scoring

- Correct: the question's points (default **+100**). Wrong or no answer: **0**.
- Correct after a hint: points × (1 − penalty), default **+60** (penalty 40 %, configurable 0–90 %).
- Speed bonus (off by default): `floor(max × (duration − response_ms) / duration)`, using the **server-recorded** response time with pauses excluded. Default max +20.
- Explanation bonus (default +20): awarded by the host after the close, only to correct answers, once per player per question.
- Host corrections: any ± amount up to 1000 with a required reason; can't take a player below zero; audited.
- Ranking: total ↓, then correct answers ↓, then cumulative correct response time ↑; anything still tied shares the rank.

Both games normalize capitalization, common accents, punctuation, spacing, a leading “The,” and `&` before comparing the guess with the answer and its accepted variants. Rebus Puzzles also accepts phrases with or without the articles “a,” “an,” and “the.” Add accepted variants for other equivalent wording.

---

## 9. Host guide

1. **New game:** title, rules (timer, reveal and advance mode, answer changes, hints and penalty, speed and explanation bonuses, min/max players, late join) and question picks. All 20 cases are selected by default, in deck order.
2. **Edit:** drag to reorder (keyboard: focus the handle, then Space and the arrow keys), edit, duplicate, delete, save to your bank, add from the bank, import/export JSON, upload or pick images, preview the player screen. A banner lists anything that would block the start.
3. **Lobby:** QR code, room code and copyable link; live player list with online status; remove players; a ready checklist; start (with confirmation).
4. **Control room:** keep this window private; it shows the answer key. Open **Audience screen** (`/display/:id`) in another window to screen-share. Pause/resume, close answers early, reveal (manual reveal mode), next question, award bonuses, correct scores, end the game.
5. **Results:** podium, full table, toughest cases, CSV export. Players see their own question-by-question breakdown.

---

## 10. Troubleshooting

| Symptom | Fix |
|---|---|
| "Setup needed" screen | `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` were missing at build time. Set them in Vercel and redeploy. |
| Players can't join: "Anonymous sign-ins are disabled" | Enable anonymous sign-ins in Supabase Auth. |
| Joins start failing after ~30 players on office Wi-Fi | Raise the anonymous sign-in rate limit (section 4, step 3). |
| Connection pill says **Synced**, not **Live** | Realtime isn't connected (blocked websocket or `game_events` missing from the publication). The game still works through polling. |
| Image upload fails with 500 | `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` aren't set on the server, or the `meme-images` bucket is missing. |
| "You are signed in as the host" when joining | Hosts can't play their own game. Use a private window or another device. |
| Deep link 404 on Vercel | Make sure `vercel.json` is deployed (it rewrites SPA routes to `index.html`). |
| Need to inspect a game | Read `public.audit_log`, `public.score_ledger` and `private.client_diagnostics` (image failures) in the SQL editor. |

## 11. Known limitations

- The upload endpoint's per-user throttle is per serverless instance (best effort); the Storage bucket also enforces size and MIME type.
- Online/offline status updates within about 20 seconds (heartbeat-based). Realtime signals make joins and state changes appear immediately.
- One anonymous session per browser: two people sharing a browser profile are one player.
