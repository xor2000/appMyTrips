import path from 'node:path';
import { createApp } from '../src/app';
import { migrate } from '../src/node/migrate';
import { asD1, openDatabase } from '../src/node/sqlite';

/** Remplace `cloudflare:test` et `cloudflare:workers` : mêmes bindings que vitest.config.ts. */
const db = openDatabase(':memory:');

export const env = {
  DB: asD1(db),
  AUTH_SECRET: 'secret-de-test',
  ADMIN_EMAILS: 'admin@example.test',
  OSRM_URL: 'http://127.0.0.1:9',
  TEST_MIGRATIONS: [],
};

export async function applyD1Migrations() {
  migrate(db, path.join(import.meta.dirname, '../migrations'));
}

const app = createApp();
export const exports = {
  default: { fetch: async (url: string, init?: RequestInit) => app.request(url, init, env) },
};
