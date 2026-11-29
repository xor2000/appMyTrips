import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import { parseMyMapsKml } from '../import/mymaps';
import { kmlColor, placeDescription, toKml } from './kml';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@' });

describe('toKml', () => {
  it('produit un KML valide avec un repère par lieu, dans l’ordre', () => {
    const kml = toKml({
      name: 'Samedi 12 juillet',
      places: [
        { name: 'Musée d’Orsay', lat: 48.859961, lng: 2.326561, description: 'Billet coupe-file' },
        { name: 'Le Procope', lat: 48.853, lng: 2.3387 },
      ],
      lines: [],
    });
    expect(XMLValidator.validate(kml)).toBe(true);
    const doc = parser.parse(kml).kml.Document;
    expect(doc.name).toBe('Samedi 12 juillet');
    const marks = [doc.Placemark].flat();
    expect(marks.map((m: { name: string }) => m.name)).toEqual(['Musée d’Orsay', 'Le Procope']);
    // KML : longitude, latitude.
    expect(marks[0].Point.coordinates).toBe('2.326561,48.859961');
    expect(marks[0].description).toBe('Billet coupe-file');
  });

  it('échappe les caractères spéciaux du XML', () => {
    const kml = toKml({
      name: 'A & B <test>',
      places: [{ name: 'Café "Le <Lieu>" & co', lat: 1, lng: 2, description: 'x < y & z' }],
      lines: [],
    });
    expect(XMLValidator.validate(kml)).toBe(true);
    const doc = parser.parse(kml).kml.Document;
    expect(doc.name).toBe('A & B <test>');
    expect(doc.Placemark.name).toBe('Café "Le <Lieu>" & co');
    expect(doc.Placemark.description).toBe('x < y & z');
  });

  it('ajoute les trajets en lignes, avec leur couleur', () => {
    const kml = toKml({
      name: 'Jour',
      places: [{ name: 'A', lat: 1, lng: 2, color: '#C4458A' }],
      lines: [
        {
          name: 'Voiture · 45 min',
          points: [
            { lat: 1, lng: 2 },
            { lat: 1.5, lng: 2.5 },
          ],
          color: '#2563eb',
        },
      ],
    });
    expect(XMLValidator.validate(kml)).toBe(true);
    const doc = parser.parse(kml).kml.Document;
    const marks = [doc.Placemark].flat();
    const line = marks.find((m: { LineString?: unknown }) => m.LineString);
    expect(line.name).toBe('Voiture · 45 min');
    expect(line.LineString.coordinates).toBe('2,1 2.5,1.5');
    const styles = [doc.Style].flat();
    const lineStyle = styles.find((s: { '@id': string }) => s['@id'] === line.styleUrl.slice(1));
    expect(lineStyle.LineStyle.color).toBe('ffeb6325');
    const point = marks.find((m: { Point?: unknown }) => m.Point);
    const pointStyle = styles.find((s: { '@id': string }) => s['@id'] === point.styleUrl.slice(1));
    expect(pointStyle.IconStyle.color).toBe('ff8a45c4');
  });

  it('retire les caractères de contrôle et les demi-paires isolées (XML invalide sinon)', () => {
    const kml = toKml({
      name: 'Jour\u0001',
      places: [{ name: 'A\u0000B', lat: 1, lng: 2, description: 'x\u001by\ud800z\nligne' }],
      lines: [],
    });
    expect(XMLValidator.validate(kml)).toBe(true);
    const doc = parser.parse(kml).kml.Document;
    expect(doc.name).toBe('Jour');
    expect(doc.Placemark.name).toBe('AB');
    expect(doc.Placemark.description).toBe('xyz\nligne');
  });

  it('ignore une ligne de moins de deux points', () => {
    const kml = toKml({
      name: 'Jour',
      places: [],
      lines: [{ name: 'Rien', points: [{ lat: 1, lng: 2 }] }],
    });
    expect(kml).not.toContain('LineString');
  });

  it('se relit par l’import My Maps de l’application (aller-retour)', () => {
    const kml = toKml({
      name: 'Idées',
      places: [
        { name: 'Atomium', lat: 50.8949, lng: 4.3415, description: 'Vue sur Bruxelles' },
        { name: 'Manneken-Pis', lat: 50.845, lng: 4.35 },
      ],
      lines: [],
    });
    const back = parseMyMapsKml(kml);
    expect(back.places).toEqual([
      { name: 'Atomium', lat: 50.8949, lng: 4.3415, notes: 'Vue sur Bruxelles' },
      { name: 'Manneken-Pis', lat: 50.845, lng: 4.35, notes: '' },
    ]);
  });
});

describe('kmlColor', () => {
  it('convertit #rrggbb en aabbggrr opaque', () => {
    expect(kmlColor('#0b8f94')).toBe('ff948f0b');
    expect(kmlColor('#ABCDEF')).toBe('ffefcdab');
  });

  it('refuse une couleur invalide', () => {
    expect(kmlColor('rouge')).toBeNull();
    expect(kmlColor('#fff')).toBeNull();
  });
});

describe('placeDescription', () => {
  it('assemble horaire, durée, adresse, réservation et notes, en sautant les vides', () => {
    expect(
      placeDescription({
        start: '09:30',
        end: '12:00',
        durationMin: 150,
        address: '1 rue de la Légion d’Honneur, Paris',
        bookingRef: 'ORS-1',
        bookingUrl: 'https://example.test/r',
        openingHours: null,
        notes: 'Entrée C',
      }),
    ).toBe(
      [
        '09:30 → 12:00 (2 h 30)',
        '1 rue de la Légion d’Honneur, Paris',
        'Réservation : ORS-1',
        'https://example.test/r',
        'Entrée C',
      ].join('\n'),
    );
  });

  it('donne seulement la durée sans horaire, et rien pour un lieu sans information', () => {
    expect(placeDescription({ durationMin: 45 })).toBe('45 min');
    expect(placeDescription({})).toBe('');
  });
});
