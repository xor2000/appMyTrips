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

/** Entités Wikidata autour d'un point (`list=geosearch` de Wikidata) : aucune par défaut. */
const NO_ITEMS = { query: { geosearch: [] } };

const EXTRACT = {
  query: {
    pages: {
      '7': {
        title: 'Basilique de Fourvière',
        extract:
          'Introduction.\n\n== Histoire ==\nConstruite de 1872 à 1896.\n\n== Architecture ==\nNéo-byzantine.',
      },
    },
  },
};

/** Wikidata, Wikipédia (résumé, texte et geosearch) aux adresses réelles par défaut. */
function wikimedia(
  overrides: Partial<Record<'entity' | 'labels' | 'geo' | 'extract' | 'items', unknown>> = {},
) {
  return fakeFetch((url) => {
    if (url.hostname === 'www.wikidata.org') {
      if (url.searchParams.get('list') === 'geosearch') return json(overrides.items ?? NO_ITEMS);
      return json(
        url.searchParams.get('props')?.startsWith('labels')
          ? (overrides.labels ?? LABELS)
          : (overrides.entity ?? ENTITY),
      );
    }
    if (url.pathname.startsWith('/api/rest_v1/page/summary/')) return json(SUMMARY);
    if (url.pathname === '/w/api.php') {
      if (url.searchParams.get('prop') === 'extracts') {
        return overrides.extract === 'error' ? json({}, 503) : json(overrides.extract ?? EXTRACT);
      }
      return json(overrides.geo ?? NEARBY);
    }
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
      history: 'Construite de 1872 à 1896.',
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

  it('section « Histoire » : texte brut de l’article, dans sa langue', async () => {
    const fetcher = wikimedia();
    await wikiCaller(fetcher)(ALICE, 'GET', '/api/wiki/about?ref=Q123');
    const extract = fetcher.mock.calls
      .map(([u]) => new URL(u))
      .find((u) => u.searchParams.get('prop') === 'extracts');
    expect(extract?.hostname).toBe('fr.wikipedia.org');
    expect(extract?.searchParams.get('titles')).toBe('Basilique de Fourvière');
    expect(extract?.searchParams.get('explaintext')).toBe('1');
    expect(extract?.searchParams.get('exsectionformat')).toBe('wiki');
  });

  it('texte de l’article indisponible : fiche sans histoire, le reste est renvoyé', async () => {
    const res = await wikiCaller(wikimedia({ extract: 'error' }))(
      ALICE,
      'GET',
      '/api/wiki/about?ref=Q123',
    );
    expect(res.status).toBe(200);
    expect(res.body.history).toBeNull();
    expect(res.body.summary.title).toBe('Basilique de Fourvière');
    // Échec passager : pas de mise en cache, sinon la section manquerait un jour entier.
    expect(res.headers.get('cache-control')).toBe('no-store');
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
    // Titre français trouvé : ni recherche d'entités proches sur Wikidata, ni libellés.
    expect(fetcher.mock.calls.filter(([u]) => u.includes('list=geosearch'))).toHaveLength(1);
  });

  it('réponse utile gardée un jour par le navigateur ; réponse vide jamais', async () => {
    const full = await wikiCaller(wikimedia())(ALICE, 'GET', '/api/wiki/about?ref=Q123');
    expect(full.headers.get('cache-control')).toBe('private, max-age=86400');
    // Ni entité ni article proche (service momentanément muet, lieu isolé) : pas de mise en
    // cache, sinon la fiche resterait vide une journée.
    const empty = await wikiCaller(wikimedia({ geo: { query: { geosearch: [] } } }))(
      ALICE,
      'GET',
      `/api/wiki/about?name=${encodeURIComponent('Boulangerie Paul')}&lat=45.76&lng=4.82`,
    );
    expect(empty.status).toBe(200);
    expect(empty.body.nearby).toEqual([]);
    expect(empty.headers.get('cache-control')).toBe('no-store');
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
    // Seul appel à Wikidata : les entités proches (aucune ici, donc pas de libellés à lire).
    const wikidata = fetcher.mock.calls
      .map(([u]) => new URL(u))
      .filter((u) => u.hostname === 'www.wikidata.org');
    expect(wikidata).toHaveLength(1);
    expect(wikidata[0]!.searchParams.get('list')).toBe('geosearch');
  });

  describe('nom local (lieu à l’étranger)', () => {
    const PLAZA_GEO = {
      query: {
        geosearch: [
          { title: 'Place Neuve (Séville)', dist: 40 },
          { title: 'Hôtel de ville de Séville', dist: 120 },
          { title: 'Cathédrale de Séville', dist: 650 },
        ],
      },
    };
    const PLAZA_ENTITY = {
      entities: {
        Q9: {
          id: 'Q9',
          sitelinks: { frwiki: { title: 'Place Neuve (Séville)' } },
          claims: {
            P625: [claim('P625', { latitude: 37.389, longitude: -5.995 }, 'globecoordinate')],
          },
        },
      },
    };
    // Entités Wikidata autour du point (la plus proche d'abord) et leurs libellés.
    const PLAZA_ITEMS = {
      query: {
        geosearch: [
          { title: 'Q10', dist: 120 },
          { title: 'Q9', dist: 35 },
          { title: 'Q11', dist: 80 },
        ],
      },
    };
    const PLAZA_NAMES = {
      entities: {
        Q9: { id: 'Q9', labels: { es: { language: 'es', value: 'Plaza Nueva' } } },
        Q10: {
          id: 'Q10',
          labels: { es: { language: 'es', value: 'Casa Consistorial de Sevilla' } },
        },
        Q11: {
          id: 'Q11',
          labels: { fr: { value: 'Metropol Parasol' } },
          aliases: { es: [{ value: 'Setas de Sevilla' }] },
        },
      },
    };
    const PLAZA_SUMMARY = {
      title: 'Place Neuve (Séville)',
      extract: 'La place Neuve est une place de Séville.',
    };
    const isOverpass = (url: URL) =>
      url.hostname === 'overpass-api.de' || url.hostname === 'overpass.private.coffee';

    function seville(osmTags: Record<string, string> | null = null) {
      return fakeFetch((url) => {
        if (isOverpass(url)) return json({ elements: osmTags ? [{ tags: osmTags }] : [] });
        if (url.hostname === 'www.wikidata.org') {
          if (url.searchParams.get('list') === 'geosearch') return json(PLAZA_ITEMS);
          if (url.searchParams.get('props') === 'labels|aliases') return json(PLAZA_NAMES);
          if (url.searchParams.get('ids') === 'Q999') {
            return json({ entities: { Q999: { id: 'Q999', missing: '' } } });
          }
          if (url.searchParams.get('props')?.startsWith('labels')) return json({ entities: {} });
          return json(PLAZA_ENTITY);
        }
        if (url.pathname.startsWith('/api/rest_v1/page/summary/')) return json(PLAZA_SUMMARY);
        if (url.pathname === '/w/api.php') return json(PLAZA_GEO);
        return json({}, 404);
      });
    }
    const query = `name=${encodeURIComponent('Plaza Nueva')}&lat=37.389&lng=-5.995`;

    it('libellés Wikidata, toutes langues, des entités à moins de 300 m (pas seulement des articles français)', async () => {
      const fetcher = seville();
      const res = await wikiCaller(fetcher)(ALICE, 'GET', `/api/wiki/about?${query}`);
      expect(res.status).toBe(200);
      expect(res.body.wikidata).toBe('Q9');
      expect(res.body.summary.title).toBe('Place Neuve (Séville)');
      expect(res.body.nearby.map((a: { title: string }) => a.title)).toEqual([
        'Hôtel de ville de Séville',
        'Cathédrale de Séville',
      ]);
      const urls = fetcher.mock.calls.map(([u]) => new URL(u));
      const items = urls.find(
        (u) => u.hostname === 'www.wikidata.org' && u.searchParams.get('list') === 'geosearch',
      );
      expect(items?.searchParams.get('gscoord')).toBe('37.389|-5.995');
      expect(items?.searchParams.get('gsradius')).toBe('300');
      const names = urls.find(
        (u) =>
          u.hostname === 'www.wikidata.org' && u.searchParams.get('props') === 'labels|aliases',
      );
      // Entités de la plus proche à la plus lointaine, libellés et alias de toutes les langues.
      expect(names?.searchParams.get('ids')).toBe('Q9|Q11|Q10');
      expect(names?.searchParams.get('languages')).toBeNull();
      // Entité retrouvée par son identifiant (son article français en découle).
      expect(
        urls.some(
          (u) =>
            u.searchParams.get('ids') === 'Q9' &&
            !u.searchParams.get('props')?.startsWith('labels'),
        ),
      ).toBe(true);
    });

    it('« Les Setas de Séville » : entité d’un alias espagnol, sans article de même nom', async () => {
      const fetcher = seville();
      const res = await wikiCaller(fetcher)(
        ALICE,
        'GET',
        `/api/wiki/about?name=${encodeURIComponent('Les Setas de Séville')}&lat=37.389&lng=-5.995`,
      );
      expect(res.status).toBe(200);
      const entity = fetcher.mock.calls
        .map(([u]) => new URL(u))
        .find(
          (u) =>
            u.searchParams.get('ids') === 'Q11' && u.searchParams.get('props') !== 'labels|aliases',
        );
      expect(entity).toBeDefined();
    });

    it('tag `wikidata` de l’élément OSM : entité prise directement, même sans nom ressemblant', async () => {
      const fetcher = seville({ wikidata: 'Q9', name: 'Plaza Nueva' });
      const res = await wikiCaller(fetcher)(
        ALICE,
        'GET',
        `/api/wiki/about?${query.replace('Plaza%20Nueva', 'Point%20sur%20la%20carte')}&osm=W77`,
      );
      expect(res.status).toBe(200);
      expect(res.body.wikidata).toBe('Q9');
      expect(res.body.summary.title).toBe('Place Neuve (Séville)');
      const wikidata = fetcher.mock.calls
        .map(([u]) => new URL(u))
        .filter((u) => u.hostname === 'www.wikidata.org');
      // Entité du tag lue par son identifiant (la recherche par le nom, menée en parallèle,
      // ne trouve rien pour « Point sur la carte »).
      expect(wikidata.some((u) => u.searchParams.get('ids') === 'Q9')).toBe(true);
    });

    it('libellés Wikidata indisponibles : articles proches renvoyés, réponse non gardée', async () => {
      const fetcher = fakeFetch((url) =>
        url.hostname === 'www.wikidata.org'
          ? json({}, 503)
          : url.pathname === '/w/api.php'
            ? json(PLAZA_GEO)
            : json({}, 404),
      );
      const res = await wikiCaller(fetcher)(ALICE, 'GET', `/api/wiki/about?${query}`);
      expect(res.status).toBe(200);
      expect(res.body.wikidata).toBeNull();
      expect(res.body.nearby).toHaveLength(3);
      // Recherche incomplète : la fiche ne doit pas rester sans entité un jour entier.
      expect(res.headers.get('cache-control')).toBe('no-store');
    });

    it('libellés des entités proches en erreur (géorecherche réussie) : réponse non gardée', async () => {
      const fetcher = fakeFetch((url) => {
        if (url.hostname === 'www.wikidata.org') {
          if (url.searchParams.get('list') === 'geosearch') return json(PLAZA_ITEMS);
          return json({}, 503);
        }
        return url.pathname === '/w/api.php' ? json(PLAZA_GEO) : json({}, 404);
      });
      const res = await wikiCaller(fetcher)(ALICE, 'GET', `/api/wiki/about?${query}`);
      expect(res.status).toBe(200);
      expect(res.body.wikidata).toBeNull();
      expect(res.headers.get('cache-control')).toBe('no-store');
    });

    it('erreur MediaWiki en HTTP 200 (limite de débit) : échec, jamais « aucune entité » gardé un jour', async () => {
      const fetcher = fakeFetch((url) => {
        if (url.hostname === 'www.wikidata.org') {
          return json({
            error: { code: 'ratelimited', info: 'You have exceeded your rate limit.' },
          });
        }
        return url.pathname === '/w/api.php' ? json(PLAZA_GEO) : json({}, 404);
      });
      const res = await wikiCaller(fetcher)(ALICE, 'GET', `/api/wiki/about?${query}`);
      expect(res.status).toBe(200);
      expect(res.body.wikidata).toBeNull();
      expect(res.body.nearby).toHaveLength(3);
      expect(res.headers.get('cache-control')).toBe('no-store');
    });

    it('entité du tag OSM trouvée malgré l’échec de la recherche par le nom : réponse gardée', async () => {
      const fetcher = fakeFetch((url) => {
        if (isOverpass(url)) return json({ elements: [{ tags: { wikidata: 'Q9' } }] });
        if (url.hostname === 'www.wikidata.org') {
          if (url.searchParams.get('list') === 'geosearch') return json({}, 503);
          if (url.searchParams.get('props')?.startsWith('labels')) return json({ entities: {} });
          return json(PLAZA_ENTITY);
        }
        if (url.pathname.startsWith('/api/rest_v1/page/summary/')) return json(PLAZA_SUMMARY);
        return url.pathname === '/w/api.php' ? json(PLAZA_GEO) : json({}, 404);
      });
      const res = await wikiCaller(fetcher)(
        ALICE,
        'GET',
        `/api/wiki/about?${query.replace('Plaza%20Nueva', 'Point%20sur%20la%20carte')}&osm=W77`,
      );
      expect(res.body.wikidata).toBe('Q9');
      expect(res.headers.get('cache-control')).toBe('private, max-age=86400');
    });

    it('tag OSM invalide, multiple ou périmé : recherche par le nom', async () => {
      for (const wikidata of ['Q1;Q2', 'abc', 'Q999']) {
        const res = await wikiCaller(seville({ wikidata }))(
          ALICE,
          'GET',
          `/api/wiki/about?${query}&osm=W77`,
        );
        expect(res.body.wikidata).toBe('Q9');
        expect(res.body.summary.title).toBe('Place Neuve (Séville)');
      }
    });

    it('nom plus long que le libellé (hôtel du même nom) : pas de fiche du monument voisin', async () => {
      const res = await wikiCaller(seville())(
        ALICE,
        'GET',
        `/api/wiki/about?name=${encodeURIComponent('Hotel Plaza Nueva')}&lat=37.389&lng=-5.995`,
      );
      expect(res.body.wikidata).toBeNull();
      expect(res.body.summary).toBeNull();
    });

    it('référence sans entité (supprimée, invalide) : repli sur le nom et la position', async () => {
      const res = await wikiCaller(seville())(ALICE, 'GET', `/api/wiki/about?ref=Q999&${query}`);
      expect(res.status).toBe(200);
      expect(res.body.wikidata).toBe('Q9');
      expect(res.body.summary.title).toBe('Place Neuve (Séville)');
      expect(res.body.nearby.length).toBeGreaterThan(0);
    });

    it('référence sans entité ni position : réponse vide, sans recherche par le nom', async () => {
      const fetcher = seville();
      const res = await wikiCaller(fetcher)(ALICE, 'GET', '/api/wiki/about?ref=Q999');
      expect(res.status).toBe(200);
      expect(res.body.wikidata).toBeNull();
      expect(res.body.nearby).toEqual([]);
      expect(fetcher.mock.calls.some(([u]) => u.includes('geosearch'))).toBe(false);
    });

    it('référence introuvable reprise du tag OSM : entité non relue', async () => {
      const fetcher = seville({ wikidata: 'Q999' });
      const res = await wikiCaller(fetcher)(
        ALICE,
        'GET',
        `/api/wiki/about?ref=Q999&${query}&osm=W77`,
      );
      expect(res.body.wikidata).toBe('Q9');
      const q999 = fetcher.mock.calls.filter(
        ([u]) => new URL(u).searchParams.get('ids') === 'Q999',
      );
      expect(q999).toHaveLength(1);
    });

    it('tag OSM absent : recherche par le nom comme avant', async () => {
      const res = await wikiCaller(seville({ name: 'Plaza Nueva' }))(
        ALICE,
        'GET',
        `/api/wiki/about?${query}&osm=W77`,
      );
      expect(res.body.wikidata).toBe('Q9');
    });
  });

  it('User-Agent avec un moyen de contact (`CONTACT_URL`) : palier « identifié » de Wikimedia', async () => {
    const fetcher = wikimedia();
    await wikiCaller(fetcher, { CONTACT_URL: 'https://example.test/projet' })(
      ALICE,
      'GET',
      `/api/wiki/about?name=${encodeURIComponent('Boulangerie Paul')}&lat=45.76&lng=4.82`,
    );
    expect(fetcher.mock.calls.length).toBeGreaterThan(0);
    // Sans contact, Wikimedia classe les requêtes « non identifiées » (10 par minute et par IP,
    // partagées avec les autres Workers) : réponses 429, fiche vide.
    for (const [, init] of fetcher.mock.calls) {
      expect(new Headers(init.headers).get('user-agent')).toBe(
        'MyTrips/0.1 (+https://example.test/projet)',
      );
    }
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
