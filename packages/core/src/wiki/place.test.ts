import { describe, expect, it } from 'vitest';
import {
  commonsCategoryTitle,
  commonsFileTitle,
  htmlToText,
  osmTagsQuery,
  parseCommonsImages,
  parseOsmTags,
  parseWikivoyageGuides,
  placePractical,
} from './place';

describe('htmlToText', () => {
  it('retire les balises et décode les entités courantes', () => {
    expect(htmlToText('<a href="//x">Jean &amp; Paul</a>&nbsp;<i>(2010)</i>')).toBe(
      'Jean & Paul (2010)',
    );
    expect(htmlToText('&lt;b&gt; &#233;t&#xE9; &quot;x&quot; &#39;y&#39;')).toBe(
      '<b> été "x" \'y\'',
    );
  });

  it('espaces regroupés, texte vide pour une valeur non textuelle', () => {
    expect(htmlToText('  a \n\t b  ')).toBe('a b');
    expect(htmlToText(42)).toBe('');
  });
});

describe('titres Commons', () => {
  it('fichier et catégorie, préfixe ajouté une seule fois', () => {
    expect(commonsFileTitle('Fourvière.jpg')).toBe('File:Fourvière.jpg');
    expect(commonsFileTitle('File:Fourvière.jpg')).toBe('File:Fourvière.jpg');
    expect(commonsCategoryTitle('Basilique de Fourvière')).toBe('Category:Basilique de Fourvière');
    expect(commonsCategoryTitle('Category:X')).toBe('Category:X');
  });

  it('nom vide ou trop long : null', () => {
    expect(commonsFileTitle('  ')).toBeNull();
    expect(commonsCategoryTitle('x'.repeat(300))).toBeNull();
  });
});

const page = (title: string, info: Record<string, unknown>) => ({ title, imageinfo: [info] });
const image = (name: string, extra: Record<string, unknown> = {}) => ({
  mime: 'image/jpeg',
  url: `https://upload.wikimedia.org/${name}`,
  thumburl: `https://upload.wikimedia.org/thumb/${name}`,
  descriptionurl: `https://commons.wikimedia.org/wiki/File:${name}`,
  extmetadata: {
    Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:A">Anne</a>' },
    LicenseShortName: { value: 'CC BY-SA 4.0' },
  },
  ...extra,
});

describe('parseCommonsImages', () => {
  it('lit vignette, lien, auteur (texte) et licence, triés par titre', () => {
    const body = {
      query: {
        pages: {
          '2': page('File:B.jpg', image('B.jpg')),
          '1': page('File:A.jpg', image('A.jpg', { extmetadata: {} })),
        },
      },
    };
    expect(parseCommonsImages(body)).toEqual([
      {
        title: 'File:A.jpg',
        thumbUrl: 'https://upload.wikimedia.org/thumb/A.jpg',
        url: 'https://upload.wikimedia.org/A.jpg',
        zoomUrl: 'https://upload.wikimedia.org/A.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg',
        author: null,
        license: null,
      },
      {
        title: 'File:B.jpg',
        thumbUrl: 'https://upload.wikimedia.org/thumb/B.jpg',
        url: 'https://upload.wikimedia.org/B.jpg',
        zoomUrl: 'https://upload.wikimedia.org/B.jpg',
        pageUrl: 'https://commons.wikimedia.org/wiki/File:B.jpg',
        author: 'Anne',
        license: 'CC BY-SA 4.0',
      },
    ]);
  });

  it('écarte les fichiers qui ne sont pas des images et les liens non http(s)', () => {
    const body = {
      query: {
        pages: {
          '1': page('File:Plan.pdf', image('Plan.pdf', { mime: 'application/pdf' })),
          '2': page('File:Son.ogg', image('Son.ogg', { mime: 'audio/ogg' })),
          '3': page('File:X.jpg', image('X.jpg', { url: 'javascript:alert(1)' })),
          '4': { title: 'File:Manquant.jpg', missing: '' },
        },
      },
    };
    expect(parseCommonsImages(body)).toEqual([]);
  });

  it('image agrandie : vignette de 1280 px pour un original plus large, sinon l’original', () => {
    const big = image('Nef.jpg', {
      width: 4000,
      thumburl: 'https://upload.wikimedia.org/thumb/a/ab/Nef.jpg/480px-Nef.jpg',
    });
    const small = image('Petit.jpg', { width: 900 });
    const [nef, petit] = parseCommonsImages({
      query: { pages: { '1': page('File:Nef.jpg', big), '2': page('File:Petit.jpg', small) } },
    });
    expect(nef?.zoomUrl).toBe('https://upload.wikimedia.org/thumb/a/ab/Nef.jpg/1280px-Nef.jpg');
    expect(petit?.zoomUrl).toBe('https://upload.wikimedia.org/Petit.jpg');
  });

  it('crédit borné à 200 caractères', () => {
    const long = image('L.jpg', { extmetadata: { Artist: { value: 'x'.repeat(500) } } });
    expect(
      parseCommonsImages({ query: { pages: { '1': page('File:L.jpg', long) } } })[0]?.author,
    ).toHaveLength(200);
  });

  it('vignette absente : image entière ; réponse inattendue : liste vide', () => {
    const body = { query: { pages: { '1': page('File:C.png', image('C.png', { thumburl: 3 })) } } };
    expect(parseCommonsImages(body)[0]?.thumbUrl).toBe('https://upload.wikimedia.org/C.png');
    expect(parseCommonsImages(null)).toEqual([]);
    expect(parseCommonsImages({ query: { pages: [] } })).toEqual([]);
  });
});

describe('parseWikivoyageGuides', () => {
  it('guide Wikivoyage de chaque entité (français, sinon anglais)', () => {
    const body = {
      entities: {
        Q456: { sitelinks: { frwikivoyage: { title: 'Lyon' } } },
        Q789: { sitelinks: { enwikivoyage: { title: 'Rhône' } } },
        Q1: { sitelinks: {} },
      },
    };
    expect(parseWikivoyageGuides(body)).toEqual({
      Q456: { title: 'Lyon', url: 'https://fr.wikivoyage.org/wiki/Lyon' },
      Q789: { title: 'Rhône', url: 'https://en.wikivoyage.org/wiki/Rh%C3%B4ne' },
    });
    expect(parseWikivoyageGuides(undefined)).toEqual({});
  });
});

describe('osmTagsQuery', () => {
  it('requête Overpass des tags d’un élément', () => {
    expect(osmTagsQuery('N123')).toBe('[out:json][timeout:8];node(123);out tags;');
    expect(osmTagsQuery('W45')).toBe('[out:json][timeout:8];way(45);out tags;');
    expect(osmTagsQuery('R6')).toBe('[out:json][timeout:8];relation(6);out tags;');
  });

  it('référence invalide : null', () => {
    expect(osmTagsQuery('X1')).toBeNull();
    expect(osmTagsQuery('N1);out;')).toBeNull();
    expect(osmTagsQuery('')).toBeNull();
  });
});

describe('parseOsmTags', () => {
  it('tags textuels du premier élément', () => {
    expect(parseOsmTags({ elements: [{ tags: { fee: 'no', level: 2, name: 'X' } }] })).toEqual({
      fee: 'no',
      name: 'X',
    });
    expect(parseOsmTags({ elements: [] })).toBeNull();
    expect(parseOsmTags('nope')).toBeNull();
  });
});

describe('placePractical', () => {
  it('horaires, contact, tarif, accessibilité et réservation', () => {
    expect(
      placePractical({
        opening_hours: 'Mo-Su 07:00-19:00',
        'contact:phone': '+33 4 78 25 13 01',
        'contact:website': 'https://www.fourviere.org',
        fee: 'yes',
        charge: '12 EUR',
        wheelchair: 'limited',
        reservation: 'recommended',
      }),
    ).toEqual({
      openingHours: 'Mo-Su 07:00-19:00',
      phone: '+33 4 78 25 13 01',
      website: 'https://www.fourviere.org',
      fee: 'paid',
      charge: '12 EUR',
      wheelchair: 'limited',
      reservation: 'recommended',
    });
  });

  it('valeurs inconnues ignorées ; rien d’utile : null', () => {
    expect(
      placePractical({ fee: 'donation', wheelchair: 'peut-être', website: 'ftp://x', name: 'X' }),
    ).toBeNull();
    expect(placePractical({ fee: 'no', phone: '01 02' })).toEqual({
      openingHours: null,
      phone: '01 02',
      website: null,
      fee: 'free',
      charge: null,
      wheelchair: null,
      reservation: null,
    });
    expect(placePractical(null)).toBeNull();
  });
});
