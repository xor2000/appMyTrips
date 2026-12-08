import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Rejoue toute la suite d'API (test/) sur Node.js et SQLite, comme en production : les modules
// `cloudflare:*` sont remplacés par test-node/cloudflare-shim.ts.
const shim = path.join(import.meta.dirname, 'test-node/cloudflare-shim.ts');

export default defineConfig({
  resolve: { alias: { 'cloudflare:test': shim, 'cloudflare:workers': shim } },
  test: {
    include: ['test/**/*.test.ts', 'test-node/**/*.test.ts'],
    setupFiles: ['./test/apply-migrations.ts'],
    testTimeout: 20_000,
  },
});
