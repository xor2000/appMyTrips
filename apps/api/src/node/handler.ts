import { createApp } from '../app';
import { timingSafeEqualText } from '../auth/crypto';
import type { Bindings } from '../env';
import { RELAY_HOST_HEADER, RELAY_IP_HEADER, RELAY_KEY_HEADER } from '../relay-protocol';

/**
 * API servie par Node.js. Seul le Worker relais, qui détient `relayKey`, peut l'appeler : l'hôte
 * public et l'adresse IP du visiteur viennent de ses en-têtes, jamais de ceux du visiteur.
 */
export function createHandler(options: {
  env: Omit<Bindings, 'ASSETS'>;
  relayKey: string;
}): (request: Request) => Promise<Response> {
  if (options.relayKey.length < 32) throw new Error('RELAY_KEY : 32 caractères au moins');
  const app = createApp();
  return async (request) => {
    const key = request.headers.get(RELAY_KEY_HEADER) ?? '';
    if (!timingSafeEqualText(key, options.relayKey)) {
      return Response.json({ error: 'forbidden' }, { status: 403 });
    }
    const source = new URL(request.url);
    const headers = new Headers(request.headers);
    const host = headers.get(RELAY_HOST_HEADER) || source.host;
    const ip = headers.get(RELAY_IP_HEADER);
    for (const name of [RELAY_KEY_HEADER, RELAY_HOST_HEADER, RELAY_IP_HEADER, 'cf-connecting-ip']) {
      headers.delete(name);
    }
    headers.set('host', host);
    if (ip) headers.set('cf-connecting-ip', ip);
    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    return app.fetch(
      new Request(`https://${host}${source.pathname}${source.search}`, {
        method: request.method,
        headers,
        ...(hasBody && { body: request.body, duplex: 'half' }),
      } as RequestInit),
      options.env,
    );
  };
}
