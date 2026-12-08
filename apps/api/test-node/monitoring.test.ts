import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHandler } from '../src/node/handler';
import { createMonitoring, parseStack } from '../src/node/monitoring';
import { env } from './cloudflare-shim';

const HOST = 'mytrips.example.test';
const CONFIG = {
  UMAMI_URL: 'http://suivi.test:8080',
  UMAMI_WEBSITE_ID: 'site-1',
  SENTRY_DSN: 'http://cle@suivi.test:8080/3',
};
const outbound = vi.fn<typeof fetch>();
beforeEach(() => {
  outbound.mockReset().mockImplementation(async () => new Response('{}'));
});

function setup(config = CONFIG, bindings: typeof env = env) {
  const handler = createHandler({
    env: bindings,
    front: () => new Response('front'),
    publicHost: HOST,
    monitoring: createMonitoring(config, outbound),
  });
  return (path: string, body: unknown, headers: Record<string, string> = {}) =>
    handler(
      new Request(`http://${HOST}/api/${path}`, {
        method: 'POST',
        headers: { host: HOST, origin: `https://${HOST}`, 'user-agent': 'Navigateur', ...headers },
        body: JSON.stringify(body),
      }),
      '192.0.2.7',
    );
}
const sent = (call = 0) => {
  const [url, init] = outbound.mock.calls[call]!;
  return { url, headers: init!.headers as Record<string, string>, body: String(init!.body) };
};

describe('visites', () => {
  it("transmet la page à Umami avec l'adresse et le navigateur du visiteur", async () => {
    const res = await setup()('monitoring/view', { route: '/trips/:id', screen: '1280x900' });
    expect(res.status).toBe(204);
    const { url, headers, body } = sent();
    expect(url).toBe('http://suivi.test:8080/api/send');
    expect(headers).toMatchObject({ 'x-real-ip': '192.0.2.7', 'user-agent': 'Navigateur' });
    expect(JSON.parse(body)).toEqual({
      type: 'event',
      payload: { website: 'site-1', hostname: HOST, url: '/trips/:id', screen: '1280x900' },
    });
  });

  it('refuse une adresse réelle, une autre origine et un envoi trop gros', async () => {
    const post = setup();
    expect((await post('monitoring/view', { route: '/invitation/Jeton123' })).status).toBe(400);
    expect(
      (await post('monitoring/view', { route: '/' }, { origin: 'https://autre.test' })).status,
    ).toBe(403);
    expect((await post('monitoring/error', { name: 'x'.repeat(40_000) })).status).toBe(413);
    expect(outbound).not.toHaveBeenCalled();
  });

  it('reste muet sans configuration, et quand le suivi est en panne', async () => {
    expect((await setup({} as typeof CONFIG)('monitoring/view', { route: '/' })).status).toBe(204);
    expect(outbound).not.toHaveBeenCalled();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    outbound.mockRejectedValue(new TypeError('panne'));
    expect((await setup()('monitoring/view', { route: '/' })).status).toBe(204);
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    warn.mockRestore();
  });
});

describe('erreurs', () => {
  it('transmet une erreur du front à Bugsink', async () => {
    const stack = 'TypeError: x\n    at f (https://site.test/_app/a.js:1:20)';
    const res = await setup()('monitoring/error', {
      name: 'TypeError',
      message: 'x',
      stack,
      route: '/',
    });
    expect(res.status).toBe(204);
    const { url, headers, body } = sent();
    expect(url).toBe('http://suivi.test:8080/api/3/envelope/');
    expect(headers['x-sentry-auth']).toContain('sentry_key=cle');
    const [header, item, payload] = body.split('\n').map((line) => line && JSON.parse(line));
    expect(item).toEqual({ type: 'event', length: Buffer.byteLength(JSON.stringify(payload)) });
    expect(header.event_id).toBe(payload.event_id);
    expect(payload).toMatchObject({ platform: 'javascript', tags: { source: 'front' } });
    expect(payload.exception.values[0]).toMatchObject({
      type: 'TypeError',
      stacktrace: { frames: [{ function: 'f', lineno: 1, colno: 20, in_app: true }] },
    });
  });

  it("signale une panne de l'API par sa route, sans l'adresse demandée", async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = {
      ...env,
      DB: {
        prepare() {
          throw new Error('base en panne');
        },
      },
    } as unknown as typeof env;
    const res = await setup(CONFIG, broken)('auth/login', {
      email: 'a@example.test',
      password: 'mot de passe',
    });
    expect(res.status).toBe(500);
    const payload = JSON.parse(sent().body.split('\n')[2]!);
    expect(payload).toMatchObject({ platform: 'node', transaction: '/api/auth/login' });
    expect(payload.exception.values[0]).toMatchObject({ type: 'Error', value: 'base en panne' });
    expect(sent().body).not.toContain('mot de passe');
    log.mockRestore();
  });

  it('se limite à 30 erreurs par minute', async () => {
    const post = setup();
    for (let i = 0; i < 40; i++) await post('monitoring/error', { name: 'E', message: 'x' });
    expect(outbound).toHaveBeenCalledTimes(30);
  });

  it('lit les piles de V8 et de Firefox, la plus récente en dernier', () => {
    expect(parseStack('Error\n    at g (/srv/a.ts:2:3)\n    at node:internal/x:4:5')).toEqual([
      { function: '?', filename: 'node:internal/x', lineno: 4, colno: 5, in_app: false },
      { function: 'g', filename: '/srv/a.ts', lineno: 2, colno: 3, in_app: true },
    ]);
    expect(parseStack('h@https://site.test/a.js:6:7')).toMatchObject([
      { function: 'h', filename: 'https://site.test/a.js', lineno: 6 },
    ]);
    expect(parseStack(undefined)).toEqual([]);
  });
});
