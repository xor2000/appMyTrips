import { RELAY_HOST_HEADER, RELAY_IP_HEADER, RELAY_KEY_HEADER } from './relay-protocol';

/** Bindings du Worker de production (voir wrangler.prod.jsonc). */
export interface RelayBindings {
  /** Service Workers VPC : API Node.js, jointe à travers le tunnel Cloudflare du serveur. */
  API_VPC?: { fetch: typeof fetch };
  /** Adresse directe de l'API, pour les essais locaux et les e2e (remplace API_VPC). */
  API_URL?: string;
  /** Secret partagé avec le serveur (wrangler secret put). */
  RELAY_KEY?: string;
  /** « 1 » : l'API répond 503 sans joindre le serveur (bascule, maintenance). */
  MAINTENANCE?: string;
}

function unavailable(error: string): Response {
  return Response.json(
    { error },
    { status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '60' } },
  );
}

/**
 * Worker de production : Cloudflare sert le front (assets) et ce relais transmet /api/* à l'API
 * hébergée à la maison. Le navigateur ne voit qu'une origine : cookies et contrôle CSRF inchangés.
 */
export default {
  async fetch(request: Request, env: RelayBindings): Promise<Response> {
    if (env.MAINTENANCE === '1') return unavailable('maintenance');
    if (!env.RELAY_KEY || (!env.API_URL && !env.API_VPC)) return unavailable('unavailable');

    const url = new URL(request.url);
    const headers = new Headers(request.headers);
    // `set` écrase toute valeur envoyée par le visiteur.
    headers.set(RELAY_KEY_HEADER, env.RELAY_KEY);
    headers.set(RELAY_HOST_HEADER, request.headers.get('host') ?? url.host);
    headers.set(RELAY_IP_HEADER, request.headers.get('cf-connecting-ip') ?? '');
    const target = `${env.API_URL ?? 'http://mytrips-api'}${url.pathname}${url.search}`;
    const init: RequestInit = {
      method: request.method,
      headers,
      body: request.body,
      redirect: 'manual',
    };
    try {
      const response = env.API_URL
        ? await fetch(target, init)
        : await env.API_VPC!.fetch(target, init);
      // Tunnel coupé ou serveur éteint : Cloudflare répond une page d'erreur 52x / 530.
      if (response.status >= 520) {
        console.error(`API injoignable : ${response.status}`);
        return unavailable('unavailable');
      }
      return response;
    } catch (error) {
      console.error('API injoignable', error);
      return unavailable('unavailable');
    }
  },
};
