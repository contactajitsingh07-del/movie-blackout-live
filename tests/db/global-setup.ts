import pg from 'pg';
// @ts-expect-error — plain ESM script without type declarations
import { applyMigrations } from '../../scripts/apply-migrations.mjs';

const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? 'postgres://mbl:mbl@localhost:5432/postgres';

function withDb(url: string, db: string) {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
}

export default async function setup({ provide }: { provide: (key: 'dbUrl', value: string) => void }) {
  const dbName = `mbl_test_${process.pid}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`drop database if exists ${dbName}`);
  await admin.query(`create database ${dbName} template template0 encoding 'UTF8' locale 'C.UTF-8'`);
  await admin.end();

  const url = withDb(ADMIN_URL, dbName);
  const log = console.log;
  console.log = () => {};
  try {
    await applyMigrations(url, { stub: true, seed: true });
  } finally {
    console.log = log;
  }
  provide('dbUrl', url);

  return async () => {
    const a = new pg.Client({ connectionString: ADMIN_URL });
    await a.connect();
    await a.query(`drop database if exists ${dbName} with (force)`);
    await a.end();
  };
}
