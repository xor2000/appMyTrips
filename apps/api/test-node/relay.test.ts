import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHandler } from '../src/node/handler';
import relay, { type RelayBindings } from '../src/relay';
import { env } from './cloudflare-shim';

const KEY = 'k'.repeat(40);
const handler = createHandler({ env, relayKey: KEY });
/** Relais branché directement sur le serveur Node.js, comme à travers le tunnel. */
const bindings: RelayBindings = {
  RELAY_KEY: KEY,
  API_VPC: {
    fetch: (async (url: string, init: RequestInit) =>
      handler(new Request(url, { ...init, duplex: 'half' } as RequestInit))) as typeof fetch,
  },
};
const HOST = 'mytrips.example.test';

function send(path: string, init: RequestInit = {}, b = bindings) {
  const headers = new Headers(init.headers);
  headers.set('host', HOST);
  return relay.fetch(new Request(`https://${HOST}${path}`, { ...init, headers }), b);
}

afterEach(() => vi.restoreAllMocks());

describe('relais vers le serveur', () => {
  it("transmet la requête et la réponse de l'API", async () => {
    const res = await send('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("garde le contrôle CSRF sur l'hôte public", async () => {
    const post = (origin: string) =>
      send('/api/auth/login', { method: 'POST', headers: { origin }, body: '{}' });
    expect((await post('https://autre.example.test')).status).toBe(403);
    expect((await post(`https://${HOST}`)).status).toBe(400);
  });

  it('refuse un appel sans la clé du relais', async () => {
    const res = await handler(new Request('http://127.0.0.1/api/health'));
    expect(res.status).toBe(403);
    expect(() => createHandler({ env, relayKey: '' })).toThrow(/RELAY_KEY/);
  });

  it('écrase les en-têtes du relais envoyés par le visiteur', async () => {
    let seen = new Headers();
    await send(
      '/api/health',
      { headers: { 'x-relay-ip': '1.1.1.1', 'x-relay-key': 'x', 'cf-connecting-ip': '9.9.9.9' } },
      {
        RELAY_KEY: KEY,
        API_VPC: {
          fetch: (async (_url: string, init: RequestInit) => {
            seen = new Headers(init.headers);
            return new Response();
          }) as typeof fetch,
        },
      },
    );
    expect(seen.get('x-relay-ip')).toBe('9.9.9.9');
    expect(seen.get('x-relay-key')).toBe(KEY);
    expect(seen.get('x-relay-host')).toBe(HOST);
  });

  it('répond 503 en maintenance, serveur éteint ou mal configuré', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = (fetcher: () => Promise<Response>) =>
      send('/api/health', {}, { RELAY_KEY: KEY, API_VPC: { fetch: fetcher as typeof fetch } });
    const cases = [
      await send('/api/health', {}, { ...bindings, MAINTENANCE: '1' }),
      await send('/api/health', {}, {}),
      await down(() => Promise.reject(new Error('tunnel'))),
      await down(async () => new Response('', { status: 530 })),
    ];
    expect(cases.map((r) => r.status)).toEqual([503, 503, 503, 503]);
  });
});
