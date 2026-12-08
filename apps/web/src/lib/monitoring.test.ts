import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetcher = vi.fn<typeof fetch>();
let monitoring: typeof import('./monitoring.ts');
const bodies = () =>
  fetcher.mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body))] as const);

beforeEach(async () => {
  fetcher.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetcher);
  vi.resetModules();
  monitoring = await import('./monitoring.ts');
});
afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

describe('visites', () => {
  it('envoie le modèle de la page, jamais son adresse', () => {
    history.replaceState(null, '', '/reinitialisation/jeton-secret');
    monitoring.trackView('/reinitialisation/[token]');
    const [[url, body]] = bodies() as [readonly [string, { route: string }]];
    expect(url).toBe('/api/monitoring/view');
    expect(body.route).toBe('/reinitialisation/:token');
    expect(JSON.stringify(body)).not.toContain('jeton-secret');
  });

  it("n'envoie rien pour une adresse inconnue", () => {
    monitoring.trackView(null);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('erreurs', () => {
  it("retire l'adresse de la page du message et de la pile", () => {
    history.replaceState(null, '', '/invitation/jeton-secret?a=1');
    const error = new TypeError('échec sur /invitation/jeton-secret');
    error.stack = 'f@https://site.test/invitation/jeton-secret?a=1:3:4';
    monitoring.reportError(error, '/invitation/[token]');
    const [[url, body]] = bodies() as [readonly [string, Record<string, string>]];
    expect(url).toBe('/api/monitoring/error');
    expect(body).toMatchObject({ name: 'TypeError', route: '/invitation/:token' });
    expect(body.stack).toBe('f@https://site.test/(page):3:4');
    expect(JSON.stringify(body)).not.toContain('jeton-secret');
  });

  it('ignore les erreurs attendues, les répétitions et les valeurs absentes', () => {
    for (const name of ['AbortError', 'ApiError', 'NetworkError']) {
      monitoring.reportError(Object.assign(new Error('x'), { name }), '/');
    }
    monitoring.reportError(null, '/');
    expect(fetcher).not.toHaveBeenCalled();
    monitoring.reportError(new Error('même'), '/');
    monitoring.reportError(new Error('même'), '/');
    monitoring.reportError('texte levé', '/');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('se limite à dix erreurs par chargement', () => {
    for (let i = 0; i < 20; i++) monitoring.reportError(new Error(`n° ${i}`), '/');
    expect(fetcher).toHaveBeenCalledTimes(10);
  });
});
