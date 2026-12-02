import { describe, expect, it } from 'vitest';
import {
  findArticleByName,
  findEntityByNames,
  osmWikidataId,
  parseHistorySection,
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

describe('parseWikidataEntity : entité inexistante', () => {
  it('entité supprimée (`missing`) : null', () => {
    expect(parseWikidataEntity({ entities: { Q999: { id: 'Q999', missing: '' } } })).toBeNull();
  });
});

describe('findEntityByNames', () => {
  // Réponse de wbgetentities pour les articles proches (sites=frwiki, titles=…).
  const body = {
    entities: {
      Q2: {
        id: 'Q2',
        sitelinks: { frwiki: { title: 'Hôtel de ville de Séville' } },
        labels: { es: { language: 'es', value: 'Casa Consistorial de Sevilla' } },
        aliases: { en: [{ language: 'en', value: 'Seville City Hall' }] },
      },
      Q1: {
        id: 'Q1',
        sitelinks: { frwiki: { title: 'Place Neuve (Séville)' } },
        labels: {
          fr: { language: 'fr', value: 'Place Neuve' },
          es: { language: 'es', value: 'Plaza Nueva' },
        },
      },
      '-1': { missing: '' },
    },
  };
  const titles = ['Place Neuve (Séville)', 'Hôtel de ville de Séville'];

  it('nom local retrouvé dans les libellés d’une autre langue', () => {
    expect(findEntityByNames(body, titles, 'Plaza Nueva')).toEqual({
      id: 'Q1',
      title: 'Place Neuve (Séville)',
    });
  });

  it('alias pris en compte', () => {
    expect(findEntityByNames(body, titles, 'Seville city hall')).toEqual({
      id: 'Q2',
      title: 'Hôtel de ville de Séville',
    });
  });

  it('même règle que par le titre : un seul mot en commun ne suffit pas', () => {
    expect(findEntityByNames(body, titles, 'Plaza')).toBeNull();
    expect(findEntityByNames(body, titles, 'Boulangerie Paul')).toBeNull();
  });

  it('libellé inclus dans un nom plus long (hôtel, restaurant du même nom) : pas de rapprochement', () => {
    expect(findEntityByNames(body, titles, 'Hotel Plaza Nueva')).toBeNull();
    expect(findEntityByNames(body, titles, 'Restaurante Plaza Nueva')).toBeNull();
    // Le libellé peut être plus long que le nom du lieu.
    expect(findEntityByNames(body, titles, 'Casa Consistorial')).toEqual({
      id: 'Q2',
      title: 'Hôtel de ville de Séville',
    });
  });

  it('ordre des articles (le plus proche d’abord) ; réponse inattendue : null', () => {
    const twin = {
      entities: {
        Q3: { sitelinks: { frwiki: { title: 'B' } }, labels: { es: { value: 'Plaza Nueva' } } },
        Q4: { sitelinks: { frwiki: { title: 'A' } }, labels: { es: { value: 'Plaza Nueva' } } },
      },
    };
    expect(findEntityByNames(twin, ['A', 'B'], 'Plaza Nueva')).toEqual({ id: 'Q4', title: 'A' });
    expect(findEntityByNames(null, titles, 'Plaza Nueva')).toBeNull();
    expect(findEntityByNames({ entities: [] }, titles, 'Plaza Nueva')).toBeNull();
  });
});

describe('osmWikidataId', () => {
  it('entité du tag `wikidata` d’OpenStreetMap, seulement au format Q + chiffres', () => {
    expect(osmWikidataId({ wikidata: 'Q1234' })).toBe('Q1234');
    expect(osmWikidataId({ wikidata: ' Q1234 ' })).toBe('Q1234');
    expect(osmWikidataId({ wikidata: 'Q1;Q2' })).toBeNull();
    expect(osmWikidataId({ name: 'Plaza Nueva' })).toBeNull();
    expect(osmWikidataId(null)).toBeNull();
  });
});

describe('parseHistorySection', () => {
  const body = (extract: unknown) => ({ query: { pages: { '42': { title: 'T', extract } } } });
  const ARTICLE = [
    'Introduction.',
    '',
    '== Histoire ==',
    'Elle est conçue pour l’Exposition de 1929. La construction commence en 1914.',
    '',
    '=== Restauration ===',
    'Restaurée en 2010.',
    '',
    '== Situation ==',
    'Au sud du centre.',
  ].join('\n');

  it('section « Histoire » en texte brut, sous-titres retirés, jusqu’à la section suivante', () => {
    expect(parseHistorySection(body(ARTICLE))).toBe(
      'Elle est conçue pour l’Exposition de 1929. La construction commence en 1914.\n\nRestaurée en 2010.',
    );
  });

  it('« Historique » ou « History » aussi ; casse et espaces indifférents', () => {
    expect(parseHistorySection(body('== historique ==\nFondée en 1200.'))).toBe('Fondée en 1200.');
    expect(parseHistorySection(body('==History==\nBuilt in 1900.'))).toBe('Built in 1900.');
  });

  it('texte long : coupé à la fin d’une phrase, avant 1 500 caractères, avec « … »', () => {
    const sentence = 'Une phrase de quarante caractères pile. ';
    const text = parseHistorySection(body(`== Histoire ==\n${sentence.repeat(60)}`));
    expect(text!.length).toBeLessThanOrEqual(1500);
    expect(text!.endsWith('pile. …')).toBe(true);
  });

  it('titres composés (« Histoire du château », « History and architecture »), pas « Histoire naturelle »', () => {
    expect(parseHistorySection(body('== Histoire du château ==\nBâti en 1661.'))).toBe(
      'Bâti en 1661.',
    );
    expect(parseHistorySection(body('== History and architecture ==\nBuilt in 1900.'))).toBe(
      'Built in 1900.',
    );
    expect(parseHistorySection(body('== Histoire naturelle ==\nFaune et flore.'))).toBeNull();
  });

  it('section de niveau 3 : jusqu’au titre suivant de même niveau ou supérieur', () => {
    const text = [
      '== Description ==',
      'Vue générale.',
      '=== Histoire ===',
      'Fondé en 1200.',
      '==== Détails ====',
      'Agrandi en 1300.',
      '=== Architecture ===',
      'Gothique.',
    ].join('\n');
    expect(parseHistorySection(body(text))).toBe('Fondé en 1200.\nAgrandi en 1300.');
  });

  it('coupure : jamais après une abréviation ; sans fin de phrase, au dernier espace', () => {
    const long = `== Histoire ==\n${'Construit sous Louis XIV et achevé plus tard. '.repeat(30)}Fondé en 52 av. J.-C. ${'mot '.repeat(400)}`;
    const text = parseHistorySection(body(long))!;
    expect(text.endsWith('plus tard. …')).toBe(true);
    const noPeriod = parseHistorySection(body(`== Histoire ==\n${'mot '.repeat(500)}`))!;
    expect(noPeriod.length).toBeLessThanOrEqual(1500);
    expect(noPeriod.endsWith('mot …')).toBe(true);
  });

  it('pas de section, section vide ou réponse inattendue : null', () => {
    expect(parseHistorySection(body('Intro.\n== Situation ==\nAu sud.'))).toBeNull();
    expect(parseHistorySection(body('== Histoire ==\n\n== Situation ==\nAu sud.'))).toBeNull();
    expect(parseHistorySection(body(42))).toBeNull();
    expect(parseHistorySection(null)).toBeNull();
  });
});

describe('wikipediaArticleUrl', () => {
  it('encode le titre (espaces en soulignés)', () => {
    expect(wikipediaArticleUrl('fr', 'Tour Eiffel')).toBe(
      'https://fr.wikipedia.org/wiki/Tour_Eiffel',
    );
  });
});
