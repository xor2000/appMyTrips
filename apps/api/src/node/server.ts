import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import path from 'node:path';
import { serve } from '@hono/node-server';
import type { Bindings } from '../env';
import { createFront } from './front';
import { createHandler } from './handler';
import { migrate } from './migrate';
import { createMonitoring } from './monitoring';
import { asD1, openDatabase } from './sqlite';

// Serveur de production : front et API en HTTPS (TLS_CERT, TLS_KEY), sur toutes les interfaces.
// Sans certificat (essais, e2e) : HTTP, joignable de la machine seulement.
const port = Number(process.env.PORT ?? 8787);
const { TLS_CERT, TLS_KEY, PUBLIC_URL } = process.env;
const secure = Boolean(TLS_CERT && TLS_KEY);
if (!secure && (TLS_CERT || TLS_KEY)) throw new Error('TLS_CERT et TLS_KEY vont ensemble');
if (secure && !PUBLIC_URL) throw new Error('PUBLIC_URL manquant (adresse du site)');
const file = process.env.DB_FILE;
if (!file) throw new Error('DB_FILE manquant (chemin de la base SQLite)');
if (!process.env.AUTH_SECRET) throw new Error('AUTH_SECRET manquant');

const monitoring = createMonitoring(process.env);
// Erreur hors d'une requête : signalée, puis arrêt (systemd relance le service).
process.on('uncaughtException', (error) => {
  console.error(error);
  const { name = 'Error', message = String(error), stack } = error ?? {};
  void monitoring.report({ name, message, stack, source: 'api' }).finally(() => process.exit(1));
});

const db = openDatabase(file);
const applied = migrate(
  db,
  process.env.MIGRATIONS_DIR ?? path.join(import.meta.dirname, 'migrations'),
);
if (applied.length > 0) console.log(`Migrations appliquées : ${applied.join(', ')}`);

const env = { ...process.env, DB: asD1(db) } as Omit<Bindings, 'ASSETS'>;
const handler = createHandler({
  env,
  front: createFront(process.env.FRONT_DIR ?? path.join(import.meta.dirname, 'front')),
  ...(secure && { publicHost: new URL(PUBLIC_URL!).host }),
  trustIpHeader: !secure,
  monitoring,
});
const hostname = secure ? '0.0.0.0' : '127.0.0.1';
const server = serve(
  {
    fetch: (request, { incoming }) => handler(request, incoming.socket.remoteAddress),
    hostname,
    port,
    ...(secure && {
      createServer,
      serverOptions: { cert: readFileSync(TLS_CERT!), key: readFileSync(TLS_KEY!) },
    }),
  },
  () => console.log(`MyTrips sur ${secure ? 'https' : 'http'}://${hostname}:${port}`),
);

function stop() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  // Connexions gardées ouvertes par les navigateurs : ne pas attendre leur fin.
  if ('closeIdleConnections' in server) server.closeIdleConnections();
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
