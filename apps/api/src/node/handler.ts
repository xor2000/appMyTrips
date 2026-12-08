import { matchedRoutes } from 'hono/route';
import { createApp } from '../app';
import type { Bindings } from '../env';
import { createMonitoring, type Monitoring } from './monitoring';

/**
 * Front et API sur la même origine. L'adresse IP du visiteur (bannissements) est celle de la
 * connexion ; l'en-tête `cf-connecting-ip` reçu n'est cru que si `trustIpHeader` (essais locaux).
 * `monitoring` : visites et erreurs (sans effet s'il n'est pas configuré).
 * `publicHost` : seul hôte accepté (un autre site ne peut pas viser le serveur par son propre nom).
 */
export function createHandler(options: {
  env: Omit<Bindings, 'ASSETS'>;
  front: (request: Request) => Response;
  publicHost?: string;
  trustIpHeader?: boolean;
  monitoring?: Monitoring;
}): (request: Request, remoteAddress?: string) => Promise<Response> {
  const app = createApp();
  const monitoring = options.monitoring ?? createMonitoring({});
  app.onError((error, c) => {
    if ('getResponse' in error) return error.getResponse();
    console.error(error);
    void monitoring.report({
      name: error.name,
      message: error.message,
      stack: error.stack,
      source: 'api',
      route: matchedRoutes(c)
        .filter((r) => r.method !== 'ALL')
        .at(-1)?.path,
    });
    return c.text('Internal Server Error', 500);
  });
  return async (request, remoteAddress) => {
    const source = new URL(request.url);
    const host = request.headers.get('host') ?? source.host;
    if (options.publicHost && host !== options.publicHost) {
      return Response.json({ error: 'bad_host' }, { status: 421 });
    }
    if (source.pathname !== '/api' && !source.pathname.startsWith('/api/')) {
      return options.front(request);
    }
    const headers = new Headers(request.headers);
    headers.set('host', host);
    if (!options.trustIpHeader || !headers.has('cf-connecting-ip')) {
      headers.delete('cf-connecting-ip');
      // IPv4 reçue par une écoute IPv6 : ::ffff:192.0.2.1.
      if (remoteAddress) {
        headers.set('cf-connecting-ip', remoteAddress.replace(/^::ffff:(?=\d+\.)/, ''));
      }
    }
    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    const target = source.pathname.startsWith('/api/monitoring/') ? monitoring.routes : app;
    return target.fetch(
      new Request(`https://${host}${source.pathname}${source.search}`, {
        method: request.method,
        headers,
        ...(hasBody && { body: request.body, duplex: 'half' }),
      } as RequestInit),
      options.env,
    );
  };
}
