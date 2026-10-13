#!/usr/bin/env node
// Lightweight Supabase-compatible stack for end-to-end tests and for local
// development on machines without Docker / the Supabase CLI.
//
//   Postgres (yours)  +  Supabase Auth (GoTrue binary)  +  PostgREST binary
//   + a small gateway on :54321 that mimics Supabase's URL layout
//     (/auth/v1, /rest/v1, an in-memory /storage/v1 for the meme bucket).
//
// Realtime is intentionally absent: the app detects that and falls back to
// polling, which is also what the e2e suite exercises.
//
// Env:
//   PG_ADMIN_URL   superuser URL (default postgres://mbl:mbl@localhost:5432/postgres)
//   STACK_DB       database name to (re)create (default mbl_e2e)
//   GOTRUE_BIN     path to the Supabase Auth binary (github.com/supabase/auth releases)
//   GOTRUE_MIGRATIONS  path to its migrations directory
//   POSTGREST_BIN  path to the PostgREST binary
//   STACK_PORT     gateway port (default 54321)
//
// Writes e2e/.stack/env.json with the URL and keys, then keeps running.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { applyMigrations } from './apply-migrations.mjs';
import { STACK_ANON_KEY, STACK_SECRET, STACK_SERVICE_KEY } from '../e2e/stack-keys.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN = process.env.PG_ADMIN_URL ?? 'postgres://mbl:mbl@localhost:5432/postgres';
const DB = process.env.STACK_DB ?? 'mbl_e2e';
const PORT = Number(process.env.STACK_PORT ?? 54321);
const AUTH_PORT = PORT + 10;
const REST_PORT = PORT + 11;
const SECRET = STACK_SECRET;
const PW = 'local-stack-password';
const ANON_KEY = STACK_ANON_KEY;
const SERVICE_KEY = STACK_SERVICE_KEY;

const dbUrl = (user, pass) => {
  const u = new URL(ADMIN);
  if (user) {
    u.username = user;
    u.password = pass;
  }
  u.pathname = `/${DB}`;
  return u.toString();
};

async function prepareDatabase() {
  const admin = new pg.Client({ connectionString: ADMIN });
  await admin.connect();
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.query(`create database ${DB} template template0 encoding 'UTF8' locale 'C.UTF-8'`);
  for (const [role, opts] of [
    ['anon', 'nologin noinherit'],
    ['authenticated', 'nologin noinherit'],
    ['service_role', 'nologin noinherit bypassrls'],
    ['authenticator', `login noinherit password '${PW}'`],
    ['supabase_auth_admin', `login createrole password '${PW}'`],
  ]) {
    await admin.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = '${role}') then create role ${role} ${opts}; end if; end $$`);
  }
  await admin.query(`alter role authenticator with login password '${PW}'`);
  await admin.query(`alter role supabase_auth_admin with login password '${PW}'`);
  await admin.query(`grant anon, authenticated, service_role to authenticator`);
  await admin.end();

  const db = new pg.Client({ connectionString: dbUrl() });
  await db.connect();
  await db.query(`
    create schema if not exists auth authorization supabase_auth_admin;
    grant usage on schema auth to anon, authenticated, service_role;
    grant create on database ${DB} to supabase_auth_admin;
    alter role supabase_auth_admin set search_path = auth;
    grant usage on schema public to anon, authenticated, service_role;
    -- Supabase grants these by default; mirror that so the migrations' revokes are meaningful.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  await db.end();
}

function run(name, cmd, args, env) {
  const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const log = (d) => process.env.STACK_VERBOSE && process.stdout.write(`[${name}] ${d}`);
  child.stdout.on('data', log);
  child.stderr.on('data', log);
  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`${name} exited with code ${code}`);
      process.exit(1);
    }
  });
  children.push(child);
  return child;
}

async function waitFor(url, label, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`${label} did not start`);
}

let shuttingDown = false;
const children = [];
const shutdown = () => {
  shuttingDown = true;
  for (const c of children) c.kill('SIGTERM');
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// In-memory stand-in for Supabase Storage (meme-images bucket only).
const storage = new Map();

function gateway() {
  const server = http.createServer(async (req, res) => {
    res.setHeader('access-control-allow-origin', req.headers.origin ?? '*');
    res.setHeader('access-control-allow-headers', req.headers['access-control-request-headers'] ?? '*');
    res.setHeader('access-control-allow-methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader('access-control-expose-headers', 'content-range, x-supabase-api-version');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();

    const url = new URL(req.url, 'http://x');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);

    if (url.pathname.startsWith('/storage/v1/object/')) {
      const rest = url.pathname.slice('/storage/v1/object/'.length);
      if (req.method === 'GET' && rest.startsWith('public/meme-images/')) {
        const obj = storage.get(rest.slice('public/meme-images/'.length));
        if (!obj) return res.writeHead(404).end();
        return res.writeHead(200, { 'content-type': obj.type }).end(obj.data);
      }
      if (req.method === 'POST' && rest.startsWith('meme-images/')) {
        if (req.headers.authorization !== `Bearer ${SERVICE_KEY}`) return res.writeHead(403).end('{"error":"forbidden"}');
        storage.set(rest.slice('meme-images/'.length), { type: req.headers['content-type'], data: body });
        return res.writeHead(200, { 'content-type': 'application/json' }).end(`{"Key":"${rest}"}`);
      }
      return res.writeHead(404).end();
    }

    let target;
    if (url.pathname.startsWith('/auth/v1/')) target = `http://127.0.0.1:${AUTH_PORT}${url.pathname.slice(8)}${url.search}`;
    else if (url.pathname.startsWith('/rest/v1/')) target = `http://127.0.0.1:${REST_PORT}${url.pathname.slice(8)}${url.search}`;
    else return res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not available in local stack"}');

    const headers = { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress ?? '127.0.0.1' };
    delete headers.host;
    delete headers['content-length'];
    // Supabase's gateway maps the apikey header to Authorization when absent.
    if (!headers.authorization && headers.apikey) headers.authorization = `Bearer ${headers.apikey}`;
    try {
      const r = await fetch(target, {
        method: req.method,
        headers,
        body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
        redirect: 'manual',
      });
      const out = Buffer.from(await r.arrayBuffer());
      const h = {};
      r.headers.forEach((v, k) => {
        if (!['content-encoding', 'transfer-encoding', 'content-length', 'connection'].includes(k)) h[k] = v;
      });
      res.writeHead(r.status, h).end(out);
    } catch (e) {
      res.writeHead(502).end(String(e));
    }
  });
  // No realtime: refuse websocket upgrades so clients fall back to polling.
  server.on('upgrade', (_req, socket) => socket.destroy());
  return new Promise((r) => server.listen(PORT, () => r(server)));
}

async function main() {
  const gotrue = process.env.GOTRUE_BIN;
  const postgrest = process.env.POSTGREST_BIN;
  if (!gotrue || !postgrest) {
    console.error('Set GOTRUE_BIN, GOTRUE_MIGRATIONS and POSTGREST_BIN (see README → End-to-end tests).');
    process.exit(1);
  }
  await prepareDatabase();
  console.log(`database ${DB} ready`);

  run('auth', gotrue, [], {
    GOTRUE_DB_DRIVER: 'postgres',
    DATABASE_URL: dbUrl('supabase_auth_admin', PW),
    GOTRUE_DB_MIGRATIONS_PATH: process.env.GOTRUE_MIGRATIONS ?? resolve(dirname(gotrue), 'migrations'),
    GOTRUE_API_HOST: '127.0.0.1',
    PORT: String(AUTH_PORT),
    API_EXTERNAL_URL: `http://localhost:${PORT}/auth/v1`,
    GOTRUE_SITE_URL: process.env.SITE_URL ?? 'http://localhost:4173',
    GOTRUE_JWT_SECRET: SECRET,
    GOTRUE_JWT_EXP: '3600',
    GOTRUE_JWT_AUD: 'authenticated',
    GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_JWT_ADMIN_ROLES: 'service_role',
    GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true',
    GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED: 'true',
    GOTRUE_MAILER_AUTOCONFIRM: 'true',
    GOTRUE_DISABLE_SIGNUP: 'false',
    GOTRUE_RATE_LIMIT_ANONYMOUS_USERS: '10000',
    GOTRUE_RATE_LIMIT_TOKEN_REFRESH: '10000',
    GOTRUE_RATE_LIMIT_VERIFY: '10000',
    GOTRUE_RATE_LIMIT_EMAIL_SENT: '10000',
    GOTRUE_LOG_LEVEL: 'warn',
  });
  await waitFor(`http://127.0.0.1:${AUTH_PORT}/health`, 'Supabase Auth');
  console.log('auth ready');

  const log = console.log;
  console.log = () => {};
  try {
    await applyMigrations(dbUrl(), { seed: true });
  } finally {
    console.log = log;
  }
  console.log('migrations + seed applied');

  run('rest', postgrest, [], {
    PGRST_DB_URI: dbUrl('authenticator', PW),
    PGRST_DB_SCHEMAS: 'public',
    PGRST_DB_ANON_ROLE: 'anon',
    PGRST_JWT_SECRET: SECRET,
    PGRST_SERVER_PORT: String(REST_PORT),
    PGRST_SERVER_HOST: '127.0.0.1',
    PGRST_DB_POOL: '40',
    PGRST_LOG_LEVEL: 'warn',
  });
  await waitFor(`http://127.0.0.1:${REST_PORT}/`, 'PostgREST');
  console.log('rest ready');

  await gateway();
  const env = { url: `http://localhost:${PORT}`, anonKey: ANON_KEY, serviceKey: SERVICE_KEY, dbUrl: dbUrl() };
  mkdirSync(resolve(root, 'e2e/.stack'), { recursive: true });
  writeFileSync(resolve(root, 'e2e/.stack/env.json'), JSON.stringify(env, null, 2));
  console.log(`STACK READY ${env.url}`);
}

main().catch((e) => {
  console.error(e);
  shutdown();
  process.exit(1);
});
