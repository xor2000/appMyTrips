import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { clientIp, sameOrigin, type AuthEnv } from '../auth/session';

/** Suivi facultatif : visites vers Umami, erreurs vers Bugsink (protocole de Sentry). */
export interface MonitoringConfig {
  /** Adresse de collecte d'Umami, par exemple http://192.0.2.10:8080. */
  UMAMI_URL?: string;
  UMAMI_WEBSITE_ID?: string;
  /** DSN du projet Bugsink : http://<clé>@<hôte>/<projet>. */
  SENTRY_DSN?: string;
}

export interface ErrorReport {
  name: string;
  message: string;
  stack?: string;
  source: 'api' | 'front';
  /** Modèle de la page ou de la route, sans identifiant ni jeton. */
  route?: string;
  userAgent?: string;
}

// Modèle de route (/trips/:id), jamais l'adresse réelle : elle peut contenir un jeton
// (invitation, réinitialisation du mot de passe).
const Route = z
  .string()
  .max(100)
  .regex(/^\/[a-z/:]*$/);
const View = z.object({
  route: Route,
  language: z.string().max(35).optional(),
  screen: z
    .string()
    .regex(/^\d{1,5}x\d{1,5}$/)
    .optional(),
});
const FrontError = z.object({
  name: z.string().max(100),
  message: z.string().max(2000),
  stack: z.string().max(12_000).optional(),
  route: Route.optional(),
});

/** Appels de pile, du plus ancien au plus récent (ordre de Sentry). Formats de V8 et de Firefox. */
export function parseStack(stack = '') {
  return stack
    .split('\n')
    .flatMap((line) => {
      const match =
        /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line) ??
        /^(.*?)@(.+?):(\d+):(\d+)$/.exec(line);
      if (!match) return [];
      return {
        function: match[1] || '?',
        filename: match[2]!,
        lineno: Number(match[3]),
        colno: Number(match[4]),
        in_app: !/node:|node_modules/.test(match[2]!),
      };
    })
    .slice(0, 50)
    .reverse();
}

/** Au plus `max` passages par minute, tous visiteurs confondus. */
function limiter(max: number) {
  let start = 0;
  let count = 0;
  return () => {
    const now = Date.now();
    if (now - start >= 60_000) {
      start = now;
      count = 0;
    }
    return ++count <= max;
  };
}

export function createMonitoring(config: MonitoringConfig, outbound: typeof fetch = fetch) {
  const { UMAMI_URL, UMAMI_WEBSITE_ID, SENTRY_DSN } = config;
  const dsn = SENTRY_DSN ? new URL(SENTRY_DSN) : null;
  const allowView = limiter(120);
  const allowError = limiter(30);

  /** Un service de suivi en panne ne doit jamais gêner le site. */
  async function send(url: string, headers: Record<string, string>, body: string) {
    try {
      const res = await outbound(url, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) console.warn(`suivi : réponse ${res.status} de ${new URL(url).host}`);
      await res.body?.cancel();
    } catch (e) {
      console.warn(`suivi : ${new URL(url).host} injoignable (${(e as Error).name})`);
    }
  }

  async function report(error: ErrorReport): Promise<void> {
    if (!dsn || !allowError()) return;
    const id = randomUUID().replaceAll('-', '');
    const frames = parseStack(error.stack);
    const event = {
      event_id: id,
      timestamp: new Date().toISOString(),
      platform: error.source === 'api' ? 'node' : 'javascript',
      level: 'error',
      environment: 'production',
      ...(error.route && { transaction: error.route }),
      tags: { source: error.source },
      exception: {
        values: [
          {
            type: error.name,
            value: error.message,
            ...(frames.length > 0 && { stacktrace: { frames } }),
          },
        ],
      },
      ...(error.userAgent && { request: { headers: { 'User-Agent': error.userAgent } } }),
    };
    const payload = JSON.stringify(event);
    const header = { event_id: id, sent_at: event.timestamp };
    const item = { type: 'event', length: Buffer.byteLength(payload) };
    await send(
      `${dsn.origin}/api${dsn.pathname}/envelope/`,
      {
        'content-type': 'application/x-sentry-envelope',
        'x-sentry-auth': `Sentry sentry_version=7, sentry_client=mytrips/1.0, sentry_key=${dsn.username}`,
      },
      `${JSON.stringify(header)}\n${JSON.stringify(item)}\n${payload}\n`,
    );
  }

  // Publiques : la page de connexion est suivie aussi. Réponse immédiate, sans attendre le suivi.
  const routes = new Hono<AuthEnv>().basePath('/api/monitoring');
  routes.use('*', sameOrigin(), bodyLimit({ maxSize: 32 * 1024 }));
  routes.post('/view', async (c) => {
    const view = View.safeParse(await c.req.json().catch(() => null));
    if (!view.success) return c.json({ error: 'invalid' }, 400);
    if (UMAMI_URL && UMAMI_WEBSITE_ID && allowView()) {
      const { route, ...device } = view.data;
      const payload = {
        website: UMAMI_WEBSITE_ID,
        hostname: new URL(c.req.url).hostname,
        url: route,
        ...device,
      };
      void send(
        `${UMAMI_URL}/api/send`,
        {
          'content-type': 'application/json',
          'user-agent': c.req.header('user-agent') ?? '',
          'x-real-ip': clientIp(c),
        },
        JSON.stringify({ type: 'event', payload }),
      );
    }
    return c.body(null, 204);
  });
  routes.post('/error', async (c) => {
    const error = FrontError.safeParse(await c.req.json().catch(() => null));
    if (!error.success) return c.json({ error: 'invalid' }, 400);
    void report({ ...error.data, source: 'front', userAgent: c.req.header('user-agent') });
    return c.body(null, 204);
  });

  return { routes, report };
}

export type Monitoring = ReturnType<typeof createMonitoring>;
