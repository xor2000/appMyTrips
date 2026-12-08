import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    // Configuration SvelteKit 3 (remplace svelte.config.js). Pas de PWA ni de service worker
    // (retirés le 02/12/2026) : `static/sw.js` désinscrit celui des anciennes versions.
    sveltekit({
      // SPA : toutes les routes inconnues retombent sur index.html, servi par le serveur.
      adapter: adapter({ fallback: 'index.html' }),
      serviceWorker: { register: false },
    }),
    svelteTesting(),
  ],
  // En dev, le front (Vite) relaie /api vers le Worker local (wrangler dev, port 8787 par défaut ;
  // MYTRIPS_API_URL permet d'en changer si le port est déjà pris).
  server: {
    proxy: { '/api': process.env.MYTRIPS_API_URL ?? 'http://localhost:8787' },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
  },
});
