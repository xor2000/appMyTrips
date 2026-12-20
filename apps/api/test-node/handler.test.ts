import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { createFront } from '../src/node/front';
import { createHandler } from '../src/node/handler';
import { env } from './cloudflare-shim';

const directory = mkdtempSync(path.join(tmpdir(), 'mytrips-front-'));
mkdirSync(path.join(directory, '_app/immutable'), { recursive: true });
writeFileSync(path.join(directory, 'index.html'), '<title>MyTrips</title>');
writeFileSync(path.join(directory, '_app/immutable/a.js'), 'export {};');
afterAll(() => rmSync(directory, { recursive: true, force: true }));

const HOST = 'mytrips.example.test';
const front = createFront(directory);
const handler = createHandler({ env, front, publicHost: HOST });

function send(url: string, init: RequestInit = {}, ip = '192.0.2.1', h = handler) {
  const headers = new Headers({ host: HOST });
  new Headers(init.headers).forEach((value, name) => headers.set(name, value));
  return h(new Request(`http://${HOST}${url}`, { ...init, headers }), ip);
}

describe('front', () => {
  it('sert les fichiers, et index.html pour les routes du site', async () => {
    const script = await send('/_app/immutable/a.js');
    expect(await script.text()).toBe('export {};');
    expect(script.headers.get('content-type')).toContain('text/javascript');
    expect(script.headers.get('cache-control')).toContain('immutable');
    const page = await send('/voyages/123');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('MyTrips');
    expect(page.headers.get('cache-control')).toBe('no-cache');
  });

  it('répond 404 pour un fichier de build absent, 405 pour une écriture', async () => {
    expect((await send('/_app/immutable/ancien.js')).status).toBe(404);
    expect((await send('/', { method: 'POST', body: 'x' })).status).toBe(405);
  });

  it('compresse et revalide', async () => {
    const res = await send('/', { headers: { 'accept-encoding': 'br, gzip' } });
    expect(res.headers.get('content-encoding')).toBe('gzip');
    expect(gunzipSync(await res.arrayBuffer()).toString()).toContain('MyTrips');
    const again = await send('/', { headers: { 'if-none-match': res.headers.get('etag')! } });
    expect(again.status).toBe(304);
  });

  it('ne sort pas de son dossier', async () => {
    const res = await send('/..%2f..%2fetc/passwd');
    expect(await res.text()).toContain('MyTrips');
  });

  it('refuse de démarrer sans build', () => {
    expect(() => createFront(path.join(directory, '_app'))).toThrow(/Front absent/);
  });
});

describe('API', () => {
  it('répond, et garde le contrôle CSRF sur l’hôte du site', async () => {
    expect(await (await send('/api/health')).json()).toEqual({ ok: true });
    const post = (origin: string) =>
      send('/api/auth/login', { method: 'POST', headers: { origin }, body: '{}' });
    expect((await post('https://autre.example.test')).status).toBe(403);
    expect((await post(`https://${HOST}`)).status).toBe(400);
  });

  it('n’a plus de route publique de suivi (Umami et Bugsink retirés)', async () => {
    for (const path of ['view', 'error']) {
      const res = await send(`/api/monitoring/${path}`, {
        method: 'POST',
        headers: { origin: `https://${HOST}`, 'content-type': 'application/json' },
        body: JSON.stringify({ route: '/', name: 'Error', message: 'x' }),
      });
      expect(res.status).toBe(401);
    }
  });

  it('refuse un autre hôte que celui du site', async () => {
    for (const url of ['/', '/api/health']) {
      expect((await send(url, { headers: { host: 'pirate.example.test' } })).status).toBe(421);
    }
  });

  it("bannit d'après l'adresse de la connexion, pas d'après l'en-tête du visiteur", async () => {
    const ban = (ip: string) =>
      env.DB.prepare(
        "INSERT INTO ip_bans (ip, banned_at, last_email, failures) VALUES (?, '2026-12-08T00:00:00.000Z', '', 3)",
      )
        .bind(ip)
        .run();
    await ban('192.0.2.66');
    const login = (ip: string, spoofed: string, h = handler) =>
      send(
        '/api/auth/login',
        {
          method: 'POST',
          headers: { origin: `https://${HOST}`, 'cf-connecting-ip': spoofed },
          body: '{}',
        },
        ip,
        h,
      );
    expect((await login('::ffff:192.0.2.66', '192.0.2.1')).status).toBe(403);
    expect((await login('192.0.2.1', '192.0.2.66')).status).toBe(400);
    const local = createHandler({ env, front, trustIpHeader: true });
    expect((await login('127.0.0.1', '192.0.2.66', local)).status).toBe(403);
  });
});
