import { describe, expect, it } from 'vitest';
import {
  findArticleByName,
  parseGeosearch,
  parseWikidataEntity,
  parseWikidataLabels,
  placeFacts,
  wikidataYear,
  wikipediaArticleUrl,
} from './wiki';

const claim = (property: string, value: unknown, type = 'wikibase-entityid') => ({
  mainsnak: { snaktype: 'value', property, datavalue: { type, value } },
});
const item = (id: string) => ({ 'entity-type': 'item', id });
const time = (t: string) => ({ time: t, precision: 9 });

const fourviere = {
  entities: {
    Q123: {
      id: 'Q123',
      sitelinks: {
        enwiki: { title: 'Basilica of Notre-Dame de Fourvière' },
        frwiki: { title: 'Basilique Notre-Dame de Fourvière' },
      },
      claims: {
        P571: [claim('P571', time('+1872-00-00T00:00:00Z'), 'time')],
        P1619: [claim('P1619', time('+1896-06-16T00:00:00Z'), 'time')],
        P84: [claim('P84', item('Q1')), claim('P84', item('Q2'))],
        P149: [claim('P149', item('Q3'))],
        P1435: [claim('P1435', item('Q9259')), { mainsnak: { snaktype: 'novalue' } }],
        P625: [claim('P625', { latitude: 45.7623, longitude: 4.8226 }, 'globecoordinate')],
      },
    },
  },
};

describe('wikidataYear', () => {
  it.each([
    ['+1872-00-00T00:00:00Z', '1872'],
    ['+0800-01-01T00:00:00Z', '800'],
    ['-0050-00-00T00:00:00Z', '50 av. J.-C.'],
    ['n’importe quoi', null],
  ])('%s → %s', (input, expected) => {
    expect(wikidataYear(input)).toBe(expected);
  });
});

describe('parseWikidataEntity', () => {
  it('lit l’article (français d’abord), les dates, les liens et les coordonnées', () => {
    expect(parseWikidataEntity(fourviere)).toEqual({
      id: 'Q123',
      article: { lang: 'fr', title: 'Basilique Notre-Dame de Fourvière' },
      coords: { lat: 45.7623, lng: 4.8226 },
      inception: '1872',
      opened: '1896',
      architectIds: ['Q1', 'Q2'],
      styleIds: ['Q3'],
      heritageIds: ['Q9259'],
      description: null,
      imageFile: null,
      website: null,
      commonsCategory: null,
      locatedInIds: [],
      wikivoyage: null,
    });
  });

  it('lit description, image, site officiel, catégorie Commons, localisation et guide', () => {
    const entity = parseWikidataEntity({
      entities: {
        Q7: {
          id: 'Q7',
          descriptions: { en: { value: 'basilica' }, fr: { value: 'basilique à Lyon' } },
          sitelinks: { frwikivoyage: { title: 'Fourvière' } },
          claims: {
            P18: [claim('P18', 'Fourvière.jpg', 'string')],
            P856: [
              claim('P856', 'javascript:x', 'string'),
              claim('P856', 'https://fourviere.org', 'string'),
            ],
            P373: [claim('P373', 'Basilique de Fourvière', 'string')],
            P131: [claim('P131', item('Q456'))],
          },
        },
      },
    });
    expect(entity).toMatchObject({
      description: 'basilique à Lyon',
      imageFile: 'Fourvière.jpg',
      website: 'https://fourviere.org',
      commonsCategory: 'Basilique de Fourvière',
      locatedInIds: ['Q456'],
      wikivoyage: { title: 'Fourvière', url: 'https://fr.wikivoyage.org/wiki/Fourvi%C3%A8re' },
    });
  });

  it('article anglais à défaut ; valeurs absentes ; coordonnées invalides écartées', () => {
    const entity = parseWikidataEntity({
      entities: {
        Q5: {
          id: 'Q5',
          sitelinks: { enwiki: { title: 'Somewhere' } },
          claims: {
            P625: [claim('P625', { latitude: 200, longitude: 4 }, 'globecoordinate')],
            P84: [claim('P84', 'pas un élément', 'string')],
          },
        },
      },
    });
    expect(entity).toEqual({
      id: 'Q5',
      article: { lang: 'en', title: 'Somewhere' },
      coords: null,
      inception: null,
      opened: null,
      architectIds: [],
      styleIds: [],
      heritageIds: [],
      description: null,
      imageFile: null,
      website: null,
      commonsCategory: null,
      locatedInIds: [],
      wikivoyage: null,
    });
  });

  it('entité absente ou réponse inattendue : null', () => {
    expect(parseWikidataEntity({ entities: { '-1': { missing: '' } } })).toBeNull();
    expect(parseWikidataEntity(null)).toBeNull();
    expect(parseWikidataEntity({ entities: { Q1: { id: 'X1' } } })).toBeNull();
  });
});

describe('parseWikidataLabels et placeFacts', () => {
  it('libellés français, sinon anglais ; faits du lieu', () => {
    const labels = parseWikidataLabels({
      entities: {
        Q1: { labels: { fr: { value: 'Pierre Bossan' } } },
        Q2: { labels: { en: { value: 'Sainte-Marie Perrin' } } },
        Q3: { labels: {} },
        Q9259: { labels: { fr: { value: 'patrimoine mondial' } } },
      },
    });
    expect(labels).toEqual({
      Q1: 'Pierre Bossan',
      Q2: 'Sainte-Marie Perrin',
      Q9259: 'patrimoine mondial',
    });
    const entity = parseWikidataEntity(fourviere)!;
    expect(placeFacts(entity, labels)).toEqual({
      inception: '1872',
      opened: '1896',
      architects: ['Pierre Bossan', 'Sainte-Marie Perrin'],
      styles: [],
      heritage: ['Patrimoine mondial'],
    });
  });
});

describe('parseGeosearch', () => {
  it('articles proches, sans le lieu lui-même, sans doublon, triés par distance', () => {
    const body = {
      query: {
        geosearch: [
          { title: 'Tour métallique de Fourvière', dist: 210.4 },
          { title: 'Basilique Notre-Dame de Fourvière', dist: 0 },
          { title: 'Théâtres romains de Fourvière', dist: 95 },
          { title: 'Théâtres romains de Fourvière', dist: 96 },
          { dist: 3 },
        ],
      },
    };
    expect(parseGeosearch(body, 'fr', 'Basilique Notre-Dame de Fourvière')).toEqual([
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
    ]);
    expect(parseGeosearch({}, 'fr')).toEqual([]);
  });
});

describe('findArticleByName', () => {
  const results = [
    { title: 'Place Bellecour', distanceM: 20, url: '' },
    { title: 'Musée du Louvre', distanceM: 80, url: '' },
  ];

  it('retrouve l’article dont le nom correspond (accents, casse, ponctuation)', () => {
    expect(findArticleByName(results, 'musee du LOUVRE')).toBe('Musée du Louvre');
    expect(findArticleByName(results, 'Le Musée du Louvre (Paris)')).toBe('Musée du Louvre');
  });

  it('un seul mot en commun ne suffit pas (autre lieu du même nom)', () => {
    const near = [{ title: 'Flore', distanceM: 20, url: '' }];
    expect(findArticleByName(near, 'Café de Flore')).toBeNull();
    expect(findArticleByName(near, 'flore')).toBe('Flore');
    expect(findArticleByName(results, 'Louvre')).toBeNull();
  });

  it('aucun article ressemblant : null (jamais le plus proche par défaut)', () => {
    expect(findArticleByName(results, 'Boulangerie Paul')).toBeNull();
    expect(findArticleByName(results, 'de')).toBeNull();
  });
});

describe('wikipediaArticleUrl', () => {
  it('encode le titre (espaces en soulignés)', () => {
    expect(wikipediaArticleUrl('fr', 'Tour Eiffel')).toBe(
      'https://fr.wikipedia.org/wiki/Tour_Eiffel',
    );
  });
});
