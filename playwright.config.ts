import { defineConfig, devices } from '@playwright/test';

// Ports réglables (E2E_PORT, E2E_MOCK_PORT) : une autre copie du projet peut déjà occuper les
// ports par défaut, et `reuseExistingServer` ferait alors tourner les tests contre son serveur.
const PORT = Number(process.env.E2E_PORT ?? 8788);
const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 8798);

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
      // Base D1 locale dédiée aux e2e (.wrangler/e2e), migrée avant le démarrage.
      command: [
        'pnpm build',
        // Base repartie de zéro à chaque exécution : accumulée, la liste des voyages ralentit au
        // point de dépasser les délais d'attente des tests.
        `node -e "require('node:fs').rmSync('apps/api/.wrangler/e2e', { recursive: true, force: true })"`,
        'pnpm --filter @mytrips/api exec wrangler d1 migrations apply DB --local --persist-to .wrangler/e2e',
        `pnpm --filter @mytrips/api exec wrangler dev --port ${PORT} --persist-to .wrangler/e2e --var AUTH_SECRET:secret-e2e --var ADMIN_EMAILS:admin@example.test --var PHOTON_URL:http://localhost:${MOCK_PORT} --var OVERPASS_URLS:http://localhost:${MOCK_PORT}/overpass/api/interpreter --var OSRM_URL:http://localhost:${MOCK_PORT}/osrm --var TRANSITOUS_URL:http://localhost:${MOCK_PORT}/transitous --var WIKIPEDIA_URL:http://localhost:${MOCK_PORT}/wikipedia/{lang} --var WIKIDATA_URL:http://localhost:${MOCK_PORT}/wikidata --var WIKIDATA_SPARQL_URL:http://localhost:${MOCK_PORT}/sparql --var COMMONS_URL:http://localhost:${MOCK_PORT}/commons`,
      ].join(' && '),
      url: `http://localhost:${PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
