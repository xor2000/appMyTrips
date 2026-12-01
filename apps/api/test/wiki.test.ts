import { describe, expect, it, vi } from 'vitest';
import { ALICE, makeCaller } from './helpers';

type Route = (url: URL) => Response | Promise<Response>;

/** fetch simulé : chaque appel est routé selon son URL. */
function fakeFetch(route: Route) {
  return vi.fn(async (input: RequestInfo | URL) =>
    route(new URL(String(input))),
  ) as unknown as typeof fetch & { mock: { calls: [string, RequestInit][] } };
}

const wikiCaller = (fetcher: typeof fetch, bindings: Record<string, string | undefined> = {}) =>
  makeCaller(fetcher, { WIKIPEDIA_URL: undefined, WIKIDATA_URL: undefined, ...bindings });

const json = (body: unknown, status = 200) => Response.json(body, { status });

const claim = (property: string, value: unknown, type = 'wikibase-entityid') => ({
  mainsnak: { snaktype: 'value', property, datavalue: { type, value } },
});

const ENTITY = {
  entities: {
    Q123: {
      id: 'Q123',
      sitelinks: { frwiki: { title: 'Basilique de Fourvière' } },
      claims: {
        P571: [claim('P571', { time: '+1872-00-00T00:00:00Z' }, 'time')],
        P84: [claim('P84', { id: 'Q1' })],
        P1435: [claim('P1435', { id: 'Q9259' })],
        P625: [claim('P625', { latitude: 45.76, longitude: 4.82 }, 'globecoordinate')],
      },
    },
  },
};
const LABELS = {
  entities: {
    Q1: { labels: { fr: { value: 'Pierre Bossan' } } },
    Q9259: { labels: { fr: { value: 'patrimoine mondial' } } },
  },
};
const SUMMARY = {
  title: 'Basilique de Fourvière',
  extract: 'Basilique qui domine Lyon.',
  content_urls: { desktop: { page: 'https://fr.wikipedia.org/wiki/Basilique_de_Fourvi%C3%A8re' } },
};
const NEARBY = {
  query: {
    geosearch: [
      { title: 'Basilique de Fourvière', dist: 0 },
      { title: 'Théâtres romains de Fourvière', dist: 95 },
      { title: 'Tour métallique de Fourvière', dist: 210 },
    ],
  },
};

/** Wikidata, Wikipédia (résumé et geosearch) aux adresses réelles par défaut. */
function wikimedia(overrides: Partial<Record<'entity' | 'labels' | 'geo', unknown>> = {}) {
  return fakeFetch((url) => {
    if (url.hostname === 'www.wikidata.org') {
      return json(
        url.searchParams.get('props')?.startsWith('labels')
          ? (overrides.labels ?? LABELS)
          : (overrides.entity ?? ENTITY),
      );
    }
    if (url.pathname.startsWith('/api/rest_v1/page/summary/')) return json(SUMMARY);
    if (url.pathname === '/w/api.php') return json(overrides.geo ?? NEARBY);
    return json({}, 404);
  });
}

describe('GET /api/wiki/about', () => {
  it('lieu Wikidata : résumé, faits libellés et articles proches (sans le lieu lui-même)', async () => {
    const fetcher = wikimedia();
    const res = await wikiCaller(fetcher)(ALICE, 'GET', '/api/wiki/about?ref=Q123');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      wikidata: 'Q123',
      summary: {
        title: 'Basilique de Fourvière',
        extract: 'Basilique qui domine Lyon.',
        thumbnail: null,
        url: 'https://fr.wikipedia.org/wiki/Basilique_de_Fourvi%C3%A8re',
      },
      facts: {
        inception: '1872',
        opened: null,
        architects: ['Pierre Bossan'],
        styles: [],
        heritage: ['Patrimoine mondial'],
      },
      nearby: [
        {
          title: 'Théâtres romains de Fourvière',
          distanceM: 95,
          url: 'https://fr.wikipedia.org/wiki/Th%C3%A9%C3%A2tres_romains_de_Fourvi%C3%A8re',
        },
        {
          title: 'Tour métallique de Fourvière',
          distanceM: 210,
          url: 'https://fr.wikipedia.org/wiki/Tour_m%C3%A9tallique_de_Fourvi%C3%A8re',
        },
      ],
      description: null,
      website: null,
      photos: [],
      practical: null,
      guide: null,
    });
    // Ni image ni catégorie Commons, ni référence OSM : aucun appel à Commons ni à Overpass.
    expect(fetcher.mock.calls.some(([u]) => /commons|overpass/.test(u))).toBe(false);
    const geo = fetcher.mock.calls
      .map(([u]) => new URL(u))
      .find((u) => u.searchParams.get('list') === 'geosearch');
    expect(geo?.searchParams.get('gscoord')).toBe('45.76|4.82');
    expect(geo?.searchParams.get('gsradius')).toBe('1000');
    // Une seule recherche d'articles proches, après l'entité (centre connu).
    expect(fetcher.mock.calls.filter(([u]) => u.includes('list=geosearch'))).toHaveLength(1);
  });

  it('référence « langue:titre » : entité cherchée par son article', async () => {
    const fetcher = wikimedia();
    await wikiCaller(fetcher)(
      ALICE,
      'GET',
      `/api/wiki/about?ref=${encodeURIComponent('fr:Basilique de Fourvière')}`,
    );
    const entity = new URL(fetcher.mock.calls[0]![0]);
    expect(entity.searchParams.get('sites')).toBe('frwiki');
    expect(entity.searchParams.get('titles')).toBe('Basilique de Fourvière');
  });

  it('sans référence : article retrouvé par son nom près du point', async () => {
    const fetcher = wikimedia();
    const res = await wikiCaller(fetcher)(
      ALICE,
      'GET',
      `/api/wiki/about?name=${encodeURIComponent('basilique de fourviere')}&lat=45.76&lng=4.82`,
    );
    expect(res.status).toBe(200);
    expect(res.body.wikidata).toBe('Q123');
    expect(res.body.summary.title).toBe('Basilique de Fourvière');
    expect(fetcher.mock.calls.filter(([u]) => u.includes('list=geosearch'))).toHaveLength(1);
  });

  it('sans référence ni article ressemblant : seulement les articles proches', async () => {
    const fetcher = wikimedia();
    const res = await wikiCaller(fetcher)(
      ALICE,
      'GET',
      `/api/wiki/about?name=${encodeURIComponent('Boulangerie Paul')}&lat=45.76&lng=4.82`,
    );
    expect(res.body.wikidata).toBeNull();
    expect(res.body.summary).toBeNull();
    expect(res.body.facts).toBeNull();
    expect(res.body.nearby).toHaveLength(3);
    expect(fetcher.mock.calls.some(([u]) => u.includes('wikidata.org'))).toBe(false);
  });

  it('paramètres invalides : 400', async () => {
    const caller = wikiCaller(wikimedia());
    expect((await caller(ALICE, 'GET', '/api/wiki/about')).body.error).toBe('invalid_ref');
    expect(
      (await caller(ALICE, 'GET', `/api/wiki/about?ref=${encodeURIComponent('evil.com/x:T')}`))
        .status,
    ).toBe(400);
    const coords = await caller(ALICE, 'GET', '/api/wiki/about?name=X&lat=95&lng=4');
    expect(coords.status).toBe(400);
    expect(coords.body.error).toBe('invalid_coordinates');
  });

  it('service en erreur : 502 wiki_unavailable', async () => {
    const res = await wikiCaller(fakeFetch(() => json({}, 503)))(
      ALICE,
      'GET',
      '/api/wiki/about?ref=Q123',
    );
    expect(res.status).toBe(502);
    expect(res.body.error).toBe('wiki_unavailable');
  });

  it('adresses configurables (relais, services factices), liens toujours vers Wikipédia', async () => {
    const fetcher = fakeFetch((url) => {
      if (url.pathname === '/wd/w/api.php') {
        return json(url.searchParams.get('props')?.startsWith('labels') ? LABELS : ENTITY);
      }
      if (url.pathname === '/wp/fr/api/rest_v1/page/summary/Basilique_de_Fourvi%C3%A8re') {
        return json(SUMMARY);
      }
      if (url.pathname === '/wp/fr/w/api.php') return json(NEARBY);
      return json({}, 404);
    });
    const res = await wikiCaller(fetcher, {
      WIKIDATA_URL: 'http://relais.test/wd',
      WIKIPEDIA_URL: 'http://relais.test/wp/{lang}',
    })(ALICE, 'GET', '/api/wiki/about?ref=Q123');
    expect(res.status).toBe(200);
    expect(res.body.nearby[0].url).toMatch(/^https:\/\/fr\.wikipedia\.org\/wiki\//);
  });
  describe('fiche « Informations » : description, site, photos, infos pratiques, guide', () => {
    const RICH_ENTITY = {
      entities: {
        Q123: {
          ...ENTITY.entities.Q123,
          descriptions: { fr: { value: 'basilique à Lyon' } },
          claims: {
            ...ENTITY.entities.Q123.claims,
            P18: [claim('P18', 'Fourvière.jpg', 'string')],
            P856: [claim('P856', 'https://www.fourviere.org', 'string')],
            P373: [claim('P373', 'Basilique de Fourvière', 'string')],
            P131: [claim('P131', { id: 'Q456' })],
          },
        },
      },
    };
    const RICH_LABELS = {
      entities: {
        ...LABELS.entities,
        Q456: { labels: { fr: { value: 'Lyon' } }, sitelinks: { frwikivoyage: { title: 'Lyon' } } },
      },
    };
    const info = (title: string) => ({
      title,
      imageinfo: [
        {
          mime: 'image/jpeg',
          url: `https://upload.wikimedia.org/${title}`,
          thumburl: `https://upload.wikimedia.org/thumb/${title}`,
          descriptionurl: `https://commons.wikimedia.org/wiki/${title}`,
          extmetadata: {
            Artist: { value: '<b>Anne</b>' },
            LicenseShortName: { value: 'CC BY-SA 4.0' },
          },
        },
      ],
    });
    const commons = (url: URL) =>
      url.searchParams.get('generator') === 'categorymembers'
        ? json({
            query: {
              pages: {
                '1': info('File:Fourvière.jpg'),
                '2': info('File:Nef.jpg'),
                '3': info('File:Abside.jpg'),
              },
            },
          })
        : json({ query: { pages: { '1': info('File:Fourvière.jpg') } } });
    const OSM = {
      elements: [
        {
          type: 'node',
          id: 42,
          tags: { fee: 'no', wheelchair: 'yes', phone: '+33 4 78 25 13 01' },
        },
      ],
    };
    const isOverpass = (url: URL) =>
      url.hostname === 'overpass-api.de' || url.hostname === 'overpass.private.coffee';

    function rich(fail: { commons?: boolean; overpass?: boolean } = {}) {
      return fakeFetch((url) => {
        if (url.hostname === 'commons.wikimedia.org') {
          return fail.commons ? json({}, 503) : commons(url);
        }
        if (isOverpass(url)) return fail.overpass ? json({}, 504) : json(OSM);
        if (url.hostname === 'www.wikidata.org') {
          return json(
            url.searchParams.get('props')?.startsWith('labels') ? RICH_LABELS : RICH_ENTITY,
          );
        }
        if (url.pathname.startsWith('/api/rest_v1/page/summary/')) return json(SUMMARY);
        if (url.pathname === '/w/api.php') return json(NEARBY);
        return json({}, 404);
      });
    }

    it('image principale d’abord, puis catégorie sans doublon ; tags OSM ; guide de la commune', async () => {
      const fetcher = rich();
      const res = await wikiCaller(fetcher)(ALICE, 'GET', '/api/wiki/about?ref=Q123&osm=N42');
      expect(res.status).toBe(200);
      expect(res.body.description).toBe('basilique à Lyon');
      expect(res.body.website).toBe('https://www.fourviere.org');
      expect(res.body.photos.map((p: { title: string }) => p.title)).toEqual([
        'File:Fourvière.jpg',
        'File:Abside.jpg',
        'File:Nef.jpg',
      ]);
      expect(res.body.photos[0]).toMatchObject({ author: 'Anne', license: 'CC BY-SA 4.0' });
      expect(res.body.practical).toEqual({
        openingHours: null,
        phone: '+33 4 78 25 13 01',
        website: null,
        fee: 'free',
        charge: null,
        wheelchair: 'yes',
        reservation: null,
      });
      expect(res.body.guide).toEqual({ title: 'Lyon', url: 'https://fr.wikivoyage.org/wiki/Lyon' });

      const urls = fetcher.mock.calls.map(([u]) => new URL(u));
      const category = urls.find((u) => u.searchParams.get('generator') === 'categorymembers');
      expect(category?.searchParams.get('gcmtitle')).toBe('Category:Basilique de Fourvière');
      expect(category?.searchParams.get('gcmtype')).toBe('file');
      const overpass = fetcher.mock.calls.find(([u]) => isOverpass(new URL(u)));
      expect(String(overpass?.[1]?.body)).toBe(
        `data=${encodeURIComponent('[out:json][timeout:8];node(42);out tags;')}`,
      );
    });

    it('Commons ou Overpass en erreur : le reste de la fiche est renvoyé', async () => {
      const res = await wikiCaller(rich({ commons: true, overpass: true }))(
        ALICE,
        'GET',
        '/api/wiki/about?ref=Q123&osm=N42',
      );
      expect(res.status).toBe(200);
      expect(res.body.photos).toEqual([]);
      expect(res.body.practical).toBeNull();
      expect(res.body.summary.title).toBe('Basilique de Fourvière');
    });

    it('site officiel d’OpenStreetMap quand Wikidata n’en donne pas', async () => {
      const fetcher = fakeFetch((url) => {
        if (isOverpass(url)) {
          return json({ elements: [{ tags: { website: 'https://boulangerie.test' } }] });
        }
        if (url.pathname === '/w/api.php') return json(NEARBY);
        return json({}, 404);
      });
      const res = await wikiCaller(fetcher)(
        ALICE,
        'GET',
        `/api/wiki/about?name=${encodeURIComponent('Boulangerie Paul')}&lat=45.76&lng=4.82&osm=W7`,
      );
      expect(res.body.website).toBe('https://boulangerie.test');
      expect(res.body.practical.website).toBe('https://boulangerie.test');
    });

    it('référence OSM invalide : 400 invalid_osm', async () => {
      const res = await wikiCaller(rich())(
        ALICE,
        'GET',
        `/api/wiki/about?ref=Q123&osm=${encodeURIComponent('N1);out;')}`,
      );
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_osm');
    });

    it('adresse de Commons configurable', async () => {
      const fetcher = fakeFetch((url) => {
        if (url.pathname === '/commons/w/api.php') return commons(url);
        if (url.hostname === 'www.wikidata.org') {
          return json(
            url.searchParams.get('props')?.startsWith('labels') ? RICH_LABELS : RICH_ENTITY,
          );
        }
        if (url.pathname.startsWith('/api/rest_v1/page/summary/')) return json(SUMMARY);
        if (url.pathname === '/w/api.php') return json(NEARBY);
        return json({}, 404);
      });
      const res = await wikiCaller(fetcher, { COMMONS_URL: 'http://relais.test/commons' })(
        ALICE,
        'GET',
        '/api/wiki/about?ref=Q123',
      );
      expect(res.body.photos).toHaveLength(3);
    });
  });
});
