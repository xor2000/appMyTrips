import { defineConfig, devices } from '@playwright/test';

// Ports réglables (E2E_PORT, E2E_MOCK_PORT) : une autre copie du projet peut déjà occuper les
// ports par défaut, et `reuseExistingServer` ferait alors tourner les tests contre son serveur.
const PORT = Number(process.env.E2E_PORT ?? 8788);
const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 8798);
const API_PORT = Number(process.env.E2E_API_PORT ?? 8799);
const MOCK = `http://localhost:${MOCK_PORT}`;
/** Clé du relais, propre aux tests. */
const RELAY_KEY = 'cle-de-relais-reservee-aux-tests-e2e';

// Les e2e tournent sur le build de production servi par le Worker (wrangler dev),
// pour que le service worker et le fallback SPA se comportent comme en production.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      // Inscrit (ou connecte) le compte principal et enregistre sa session.
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        extraHTTPHeaders: { 'cf-connecting-ip': '2001:db8:e2e::1' },
      },
    },
    {
      name: 'chromium',
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        // 900 px de haut : un glisser-déposer ne doit pas faire défiler le panneau (Chromium perd
        // alors le dépôt quand Playwright fait défiler jusqu'à la cible pendant le glisser).
        viewport: { width: 1280, height: 900 },
        storageState: 'e2e/.auth/dev.json',
        // Adresse IP fictive (CF-Connecting-IP, que wrangler dev laisse passer) : les tests qui
        // provoquent un bannissement utilisent leur propre adresse (auth-helpers.ts).
        extraHTTPHeaders: { 'cf-connecting-ip': '2001:db8:e2e::2' },
      },
    },
  ],
  webServer: [
    {
      // Services externes factices (Photon, Overpass, OSRM, Transitous, Wikimedia) : appelés par le
      // Worker, pas par le navigateur.
      command: `node e2e/mock-services.mjs`,
      url: `http://localhost:${MOCK_PORT}/health`,
      env: { MOCK_SERVICES_PORT: String(MOCK_PORT) },
      reuseExistingServer: !process.env.CI,
    },
    {
      // Comme en production : API Node.js sur une base SQLite repartie de zéro (accumulée, la liste
      // des voyages ralentit au point de dépasser les délais d'attente des tests).
      command: [
        'pnpm --filter @mytrips/api run build:node',
        `node -e "const fs = require('node:fs'); fs.rmSync('apps/api/.wrangler/e2e', { recursive: true, force: true }); fs.mkdirSync('apps/api/.wrangler/e2e', { recursive: true })"`,
        'node apps/api/dist/server.mjs',
      ].join(' && '),
      port: API_PORT,
      env: {
        PORT: String(API_PORT),
        DB_FILE: 'apps/api/.wrangler/e2e/mytrips.db',
        RELAY_KEY,
        AUTH_SECRET: 'secret-e2e',
        ADMIN_EMAILS: 'admin@example.test',
        PHOTON_URL: MOCK,
        OVERPASS_URLS: `${MOCK}/overpass/api/interpreter`,
        OSRM_URL: `${MOCK}/osrm`,
        TRANSITOUS_URL: `${MOCK}/transitous`,
        WIKIPEDIA_URL: `${MOCK}/wikipedia/{lang}`,
        WIKIDATA_URL: `${MOCK}/wikidata`,
        WIKIDATA_SPARQL_URL: `${MOCK}/sparql`,
        COMMONS_URL: `${MOCK}/commons`,
      },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // Front et relais de production ; API_URL remplace le tunnel (Workers VPC).
      command: [
        'pnpm build',
        `pnpm --filter @mytrips/api exec wrangler dev -c wrangler.e2e.jsonc --port ${PORT} --var API_URL:http://127.0.0.1:${API_PORT} --var RELAY_KEY:${RELAY_KEY}`,
      ].join(' && '),
      url: `http://localhost:${PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
