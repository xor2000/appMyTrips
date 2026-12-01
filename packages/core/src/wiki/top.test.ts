import { describe, expect, it } from 'vitest';
import { parseTopScope, parseTopSparql, topCacheKey, topSparql, TOP_LIMIT } from './top';

const LYON = { lat: 45.76, lng: 4.835 };

const row = (
  id: string,
  sitelinks: number,
  extra: Record<string, { type: string; value: string }> = {},
) => ({
  item: { type: 'uri', value: `http://www.wikidata.org/entity/${id}` },
  itemLabel: { type: 'literal', value: `Lieu ${id}` },
  coord: { type: 'literal', value: 'Point(4.8226 45.7623)' },
  sitelinks: { type: 'literal', value: String(sitelinks) },
  ...extra,
});
const uri = (id: string) => ({ type: 'uri', value: `http://www.wikidata.org/entity/${id}` });

describe('parseTopScope', () => {
  it('accepte city, region, country ; refuse le reste', () => {
    expect(parseTopScope('city')).toBe('city');
    expect(parseTopScope('region')).toBe('region');
    expect(parseTopScope('country')).toBe('country');
    expect(parseTopScope('monde')).toBeNull();
    expect(parseTopScope(undefined)).toBeNull();
  });
});

describe('topSparql', () => {
  it('ville : 10 km autour du centre (longitude puis latitude)', () => {
    const q = topSparql('city', LYON);
    expect(q).toContain('"Point(4.835 45.76)"^^geo:wktLiteral');
    expect(q).toContain('wikibase:radius "10"');
    expect(q).toContain('ORDER BY DESC(?sitelinks)');
  });

  it('une ligne par lieu (GROUP BY), même avec plusieurs types ou classements', () => {
    const q = topSparql('region', LYON);
    expect(q).toContain('GROUP BY ?item ?itemLabel ?itemDescription ?coord ?sitelinks');
    expect(q).toContain('(SAMPLE(?anyType) AS ?type)');
  });

  it('région : 80 km', () => {
    expect(topSparql('region', LYON)).toContain('wikibase:radius "80"');
  });

  it('pays : lieux classés du pays du centre', () => {
    const q = topSparql('country', LYON);
    expect(q).toContain('wdt:P17 ?country');
    expect(q).toContain('wdt:P1435');
  });

  it('coordonnées arrondies : jamais de notation exponentielle ni de texte injecté', () => {
    const q = topSparql('city', { lat: 1e-7, lng: -0.000001234 });
    expect(q).toContain('"Point(0 0)"');
  });
});

describe('topCacheKey', () => {
  it('pays : clé par le nom du pays (jamais partagée entre deux pays voisins)', () => {
    expect(topCacheKey('country', LYON, 'France')).toBe('country:france');
    expect(topCacheKey('country', { lat: 50.85, lng: 4.35 }, 'Belgique')).toBe('country:belgique');
    expect(topCacheKey('country', LYON, null)).toMatch(/^country:8:\d+:\d+$/);
  });

  it('ville : case assez fine pour un rayon de 10 km (zoom 13)', () => {
    expect(topCacheKey('city', LYON)).toMatch(/^city:13:/);
    expect(topCacheKey('region', LYON)).toMatch(/^region:10:/);
  });

  it('même case pour deux centres proches, autre case pour une autre portée', () => {
    expect(topCacheKey('city', LYON)).toBe(topCacheKey('city', { lat: 45.761, lng: 4.836 }));
    expect(topCacheKey('city', LYON)).not.toBe(topCacheKey('region', LYON));
    expect(topCacheKey('city', LYON)).toMatch(/^city:\d+:\d+:\d+$/);
  });
});

describe('parseTopSparql', () => {
  it('lieux classés par notoriété, sans doublon, avec type d’étape et classement UNESCO', () => {
    const places = parseTopSparql({
      results: {
        bindings: [
          row('Q1', 80, { type: uri('Q163687'), unesco: { type: 'literal', value: 'true' } }),
          row('Q1', 80, { type: uri('Q570116') }),
          row('Q2', 120, {
            type: uri('Q33506'),
            itemDescription: { type: 'literal', value: 'musée à Lyon' },
          }),
          row('Q3', 30),
        ],
      },
    });
    expect(places).toEqual([
      {
        id: 'Q2',
        name: 'Lieu Q2',
        description: 'musée à Lyon',
        lat: 45.7623,
        lng: 4.8226,
        sitelinks: 120,
        unesco: false,
        stepType: 'museum',
      },
      {
        id: 'Q1',
        name: 'Lieu Q1',
        description: null,
        lat: 45.7623,
        lng: 4.8226,
        sitelinks: 80,
        unesco: true,
        stepType: 'monument',
      },
      {
        id: 'Q3',
        name: 'Lieu Q3',
        description: null,
        lat: 45.7623,
        lng: 4.8226,
        sitelinks: 30,
        unesco: false,
        stepType: 'attraction',
      },
    ]);
  });

  it('écarte les lignes invalides (coordonnées, identifiant, libellé égal à l’identifiant)', () => {
    const places = parseTopSparql({
      results: {
        bindings: [
          { ...row('Q1', 10), coord: { type: 'literal', value: 'Point(200 95)' } },
          { ...row('Q2', 10), item: { type: 'uri', value: 'http://evil.test/Q2' } },
          { ...row('Q3', 10), itemLabel: { type: 'literal', value: 'Q3' } },
          row('Q4', 10),
        ],
      },
    });
    expect(places.map((p) => p.id)).toEqual(['Q4']);
    expect(parseTopSparql(null)).toEqual([]);
  });

  it(`garde au plus ${TOP_LIMIT} lieux`, () => {
    const bindings = Array.from({ length: TOP_LIMIT + 10 }, (_, i) => row(`Q${i + 1}`, 500 - i));
    expect(parseTopSparql({ results: { bindings } })).toHaveLength(TOP_LIMIT);
  });
});
