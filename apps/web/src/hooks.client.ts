import type { HandleClientError } from '@sveltejs/kit/hooks';
import { page } from '$app/state';
import { reportError } from '#lib/monitoring.ts';

// Erreurs imprévues signalées au serveur, sauf en développement.
if (!import.meta.env.DEV) {
  addEventListener('error', (event) => reportError(event.error, page.route.id));
  addEventListener('unhandledrejection', (event) => reportError(event.reason, page.route.id));
}

export const handleError: HandleClientError = ({ kind, error, event }) => {
  console.error(error);
  // Pas les adresses inconnues (404 de SvelteKit).
  if (!import.meta.env.DEV && kind === 'unknown') reportError(error, event.route.id);
};
