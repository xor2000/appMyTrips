import path from 'node:path';
import { serve } from '@hono/node-server';
import type { Bindings } from '../env';
import { createHandler } from './handler';
import { migrate } from './migrate';
import { asD1, openDatabase } from './sqlite';

// Serveur de production : écoute locale seulement, jointe par le cloudflared de la machine.
const port = Number(process.env.PORT ?? 8787);
const file = process.env.DB_FILE;
if (!file) throw new Error('DB_FILE manquant (chemin de la base SQLite)');
if (!process.env.AUTH_SECRET) throw new Error('AUTH_SECRET manquant');

const db = openDatabase(file);
const applied = migrate(
  db,
  process.env.MIGRATIONS_DIR ?? path.join(import.meta.dirname, 'migrations'),
);
if (applied.length > 0) console.log(`Migrations appliquées : ${applied.join(', ')}`);

const env = { ...process.env, DB: asD1(db) } as Omit<Bindings, 'ASSETS'>;
const server = serve(
  {
    fetch: createHandler({ env, relayKey: process.env.RELAY_KEY ?? '' }),
    hostname: '127.0.0.1',
    port,
  },
  () => console.log(`API MyTrips sur http://127.0.0.1:${port}`),
);

function stop() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  // Connexions gardées ouvertes par cloudflared : ne pas attendre leur fin.
  if ('closeIdleConnections' in server) server.closeIdleConnections();
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
