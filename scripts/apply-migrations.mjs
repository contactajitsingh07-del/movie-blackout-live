#!/usr/bin/env node
// Applies supabase/migrations/*.sql (and optionally the seed) to DATABASE_URL.
//
//   DATABASE_URL=postgres://... node scripts/apply-migrations.mjs [--stub] [--seed] [--reset]
//
//   --stub   first install the Supabase auth emulation (plain Postgres only)
//   --seed   apply supabase/seed.sql afterwards
//   --reset  drop and recreate the app schemas first (destructive; test DBs only)
//
// For a real Supabase project prefer `supabase db push`; this script exists for
// CI, tests and environments without the Supabase CLI.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));

export async function applyMigrations(connectionString, { stub = false, seed = false, reset = false } = {}) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    if (reset) {
      await client.query(`
        drop schema if exists private cascade;
        drop schema if exists public cascade;
        create schema public;
        grant usage on schema public to public;
      `);
    }
    if (stub) {
      await client.query(readFileSync(resolve(root, 'supabase/tests/supabase_stub.sql'), 'utf8'));
    }
    await client.query(`grant usage on schema public to anon, authenticated, service_role`);
    const dir = resolve(root, 'supabase/migrations');
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      await client.query(readFileSync(resolve(dir, file), 'utf8'));
      console.log(`applied ${file}`);
    }
    if (seed) {
      await client.query(readFileSync(resolve(root, 'supabase/seed.sql'), 'utf8'));
      console.log('applied seed.sql');
    }
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  applyMigrations(url, { stub: args.has('--stub'), seed: args.has('--seed'), reset: args.has('--reset') }).catch(
    (err) => {
      console.error(err.message);
      if (err.where) console.error(err.where);
      process.exit(1);
    },
  );
}
