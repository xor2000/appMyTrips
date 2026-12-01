import { describe, expect, it, vi } from 'vitest';
import { ALICE, makeCaller } from './helpers';

type Route = (url: URL) => Response | Promise<Response>;

function fakeFetch(route: Route) {
  return vi.fn(async (input: RequestInfo | URL) =>
    route(new URL(String(input))),
  ) as unknown as typeof fetch & { mock: { calls: [string, RequestInit][] } };
}

const topCaller = (fetcher: typeof fetch, bindings: Record<string, string | undefined> = {}) =>
  makeCaller(fetcher, { WIKIDATA_SPARQL_URL: undefined, PHOTON_URL: undefined, ...bindings });

const json = (body: unknown, status = 200) => Response.json(body, { status });

/** Centre propre à chaque test : le cache D1 n'est pas vidé entre les tests. */
let spot = 0;
function center() {
  spot += 1;
  return { lat: -40 + spot * 0.7, lng: 100 + spot * 0.9 };
}

const SPARQL = {
  results: {
    bindings: [
      {
        item: { type: 'uri', value: 'http://www.wikidata.org/entity/Q1' },
        itemLabel: { type: 'literal', value: 'Basilique' },
        coord: { type: 'literal', value: 'Point(4.82 45.76)' },
        sitelinks: { type: 'literal', value: '80' },
        type: { type: 'uri', value: 'http://www.wikidata.org/entity/Q163687' },
      },
    ],
  },
};
const PHOTON = {
  features: [
    {
      geometry: { coordinates: [4.82, 45.76] },
      properties: {
        name: 'Fourvière',
        city: 'Lyon',
        state: 'Auvergne-Rhône-Alpes',
        country: 'France',
      },
    },
  ],
};

function services(sparql: () => Response = () => json(SPARQL)) {
  return fakeFetch((url) => {
    if (url.hostname === 'query.wikidata.org') return sparql();
    if (url.pathname === '/reverse') return json(PHOTON);
    return json({}, 404);
  });
}

describe('GET /api/poi/top', () => {
  it('interroge Wikidata (SPARQL) et nomme la zone (Photon)', async () => {
    const c = center();
    const fetcher = services();
    const res = await topCaller(fetcher)(
      ALICE,
      'GET',
      `/api/poi/top?lat=${c.lat}&lng=${c.lng}&scope=city`,
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      places: [
        {
          id: 'Q1',
          name: 'Basilique',
          description: null,
          lat: 45.76,
          lng: 4.82,
          sitelinks: 80,
          unesco: false,
          stepType: 'monument',
        },
      ],
      area: { city: 'Lyon', region: 'Auvergne-Rhône-Alpes', country: 'France' },
    });
    const sparql = fetcher.mock.calls
      .map(([u]) => new URL(u))
      .find((u) => u.pathname === '/sparql');
    expect(sparql?.searchParams.get('query')).toContain('wikibase:radius "10"');
    expect(sparql?.searchParams.get('format')).toBe('json');
    const init = fetcher.mock.calls.find(([u]) => u.includes('/sparql'))![1];
    expect(new Headers(init.headers).get('user-agent')).toMatch(/^MyTrips/);
  });

  it('lieux mis en cache (30 jours) : second appel sans SPARQL ; noms de zone toujours frais', async () => {
    const c = center();
    const first = services();
    await topCaller(first)(ALICE, 'GET', `/api/poi/top?lat=${c.lat}&lng=${c.lng}&scope=region`);
    expect(first).toHaveBeenCalled();
    const second = services();
    const res = await topCaller(second)(
      ALICE,
      'GET',
      `/api/poi/top?lat=${c.lat + 0.001}&lng=${c.lng}&scope=region`,
    );
    expect(res.status).toBe(200);
    expect(res.body.places).toHaveLength(1);
    expect(res.body.area.city).toBe('Lyon');
    expect(second.mock.calls.some(([u]) => u.includes('/sparql'))).toBe(false);
  });

  it('pays : entrée de cache propre au pays du centre, pas à la case de carte', async () => {
    const c = center();
    const path = (country: string) => {
      const fetcher = fakeFetch((url) =>
        url.hostname === 'query.wikidata.org'
          ? json(SPARQL)
          : json({ features: [{ properties: { country } }] }),
      );
      return topCaller(fetcher)(
        ALICE,
        'GET',
        `/api/poi/top?lat=${c.lat}&lng=${c.lng}&scope=country`,
      ).then(() => fetcher);
    };
    await path(`Pays A ${c.lat}`);
    const other = await path(`Pays B ${c.lat}`);
    expect(other.mock.calls.some(([u]) => u.includes('/sparql'))).toBe(true);
  });

  it('Wikidata en erreur : 502 top_unavailable, rien en cache', async () => {
    const c = center();
    const path = `/api/poi/top?lat=${c.lat}&lng=${c.lng}&scope=country`;
    const res = await topCaller(services(() => json({}, 500)))(ALICE, 'GET', path);
    expect(res.status).toBe(502);
    expect(res.body.error).toBe('top_unavailable');
    const retry = services();
    expect((await topCaller(retry)(ALICE, 'GET', path)).status).toBe(200);
    expect(retry).toHaveBeenCalled();
  });

  it('Photon en erreur : lieux quand même, zone sans nom', async () => {
    const c = center();
    const fetcher = fakeFetch((url) =>
      url.hostname === 'query.wikidata.org' ? json(SPARQL) : json({}, 503),
    );
    const res = await topCaller(fetcher)(
      ALICE,
      'GET',
      `/api/poi/top?lat=${c.lat}&lng=${c.lng}&scope=city`,
    );
    expect(res.status).toBe(200);
    expect(res.body.area).toEqual({ city: null, region: null, country: null });
  });

  it('paramètres invalides : 400', async () => {
    const caller = topCaller(services());
    expect((await caller(ALICE, 'GET', '/api/poi/top?lat=1&lng=2&scope=monde')).body.error).toBe(
      'invalid_scope',
    );
    expect((await caller(ALICE, 'GET', '/api/poi/top?lat=91&lng=2&scope=city')).body.error).toBe(
      'invalid_coordinates',
    );
    expect((await caller(ALICE, 'GET', '/api/poi/top?scope=city')).status).toBe(400);
    expect((await caller(ALICE, 'GET', '/api/poi/top?lat=&lng=&scope=city')).status).toBe(400);
  });

  it('adresse SPARQL configurable (relais, services factices)', async () => {
    const c = center();
    const fetcher = fakeFetch((url) =>
      url.pathname === '/mock/sparql' ? json(SPARQL) : json(PHOTON),
    );
    const res = await topCaller(fetcher, { WIKIDATA_SPARQL_URL: 'http://relais.test/mock/sparql' })(
      ALICE,
      'GET',
      `/api/poi/top?lat=${c.lat}&lng=${c.lng}&scope=city`,
    );
    expect(res.status).toBe(200);
    expect(res.body.places).toHaveLength(1);
  });
});
