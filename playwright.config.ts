import { defineConfig, devices } from '@playwright/test';
// @ts-expect-error — plain ESM helper without type declarations
import { STACK_ANON_KEY, STACK_SERVICE_KEY, STACK_URL } from './e2e/stack-keys.mjs';

const APP_PORT = Number(process.env.APP_PORT ?? 4173);
const reuse = !process.env.CI;

/**
 * End-to-end suite. Boots the local Supabase-compatible stack
 * (scripts/local-stack.mjs: Postgres + Supabase Auth + PostgREST, no Realtime,
 * so clients exercise the polling fallback) and a production build of the app.
 *
 * Required env: GOTRUE_BIN, POSTGREST_BIN (see README → End-to-end tests).
 * Set E2E_BASE_URL + E2E_SKIP_STACK=1 to run against an existing deployment.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 300_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${APP_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: process.env.E2E_SKIP_STACK
    ? undefined
    : [
        {
          command: 'node scripts/local-stack.mjs',
          url: `${STACK_URL}/auth/v1/health`,
          reuseExistingServer: reuse,
          timeout: 90_000,
          stdout: 'pipe',
        },
        {
          command: `npx vite build && npx vite preview --port ${APP_PORT} --strictPort`,
          url: `http://localhost:${APP_PORT}`,
          reuseExistingServer: reuse,
          timeout: 180_000,
          env: {
            VITE_SUPABASE_URL: STACK_URL,
            VITE_SUPABASE_PUBLISHABLE_KEY: STACK_ANON_KEY,
            SUPABASE_URL: STACK_URL,
            SUPABASE_SERVICE_ROLE_KEY: STACK_SERVICE_KEY,
          },
        },
      ],
});
