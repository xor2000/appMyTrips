// Visites et erreurs, envoyées au serveur du site, qui les transmet (apps/api/src/node/monitoring.ts).
// Jamais l'adresse réelle d'une page : elle peut contenir un jeton (invitation, réinitialisation).

type RouteId = string | null | undefined;

/** `/trips/[id]` devient `/trips/:id`. */
export function routeLabel(id: RouteId): string | undefined {
  return id?.replace(/\[(\w+)\]/g, ':$1').toLowerCase();
}

function send(path: string, body: unknown) {
  // keepalive : l'envoi survit à la fermeture de la page. Un échec est sans conséquence.
  fetch(`/api/monitoring/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
}

export function trackView(id: RouteId): void {
  const route = routeLabel(id);
  if (!route) return;
  send('view', {
    route,
    language: navigator.language,
    screen: `${screen.width}x${screen.height}`,
  });
}

// Attendues (réseau coupé, requête annulée), ou déjà signalées par le serveur (ApiError).
const IGNORED = new Set(['AbortError', 'ApiError', 'NetworkError']);
const MAX_REPORTS = 10;
const reported = new Set<string>();

/** Signale une erreur imprévue, une seule fois par chargement du site. */
export function reportError(error: unknown, id: RouteId): void {
  if (error === null || error === undefined) return;
  const { name, message, stack } =
    error instanceof Error ? error : new Error(String(error), { cause: error });
  if (IGNORED.has(name)) return;
  const key = `${name}:${message}`;
  if (reported.has(key) || reported.size >= MAX_REPORTS) return;
  reported.add(key);
  // Une pile de navigateur peut citer la page elle-même, avec son jeton.
  const address = location.pathname + location.search;
  const clean = (text: string) =>
    address === '/'
      ? text
      : text.replaceAll(address, '/(page)').replaceAll(location.pathname, '/(page)');
  send('error', {
    name: name.slice(0, 100),
    message: clean(message).slice(0, 2000),
    stack: stack && clean(stack).slice(0, 12_000),
    route: routeLabel(id),
  });
}
