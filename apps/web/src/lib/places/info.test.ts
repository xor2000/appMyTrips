import { describe, expect, it } from 'vitest';
import { days, makePoi, makeStay, makeStep } from '#lib/test/fixtures.ts';
import { placeInfo, poiInfo, stayInfo, stepInfo } from './info';

describe('fiche « Informations » : un même modèle pour toutes les sources de lieux', () => {
  it('étape d’un jour : catégorie « type · jour », champs saisis, photo, visite, date météo', () => {
    const visit = {
      date: '2026-07-11',
      start: { time: '10:00', dayOffset: 0 },
      end: { time: '12:00', dayOffset: 0 },
    };
    const info = stepInfo(
      makeStep({
        dayId: 'd2',
        notes: 'Coupe-file',
        openingHours: 'Tu-Su 09:00-18:00',
        bookingRef: 'AB12',
        bookingUrl: 'https://billets.test',
        osmRef: 'N1000',
      }),
      days,
      '/p/1',
      visit,
    );
    expect(info).toMatchObject({
      name: 'Musée du Louvre',
      type: 'museum',
      category: 'Musée · J2',
      address: 'Rue de Rivoli, 75001 Paris',
      lat: 48.8606,
      lng: 2.3376,
      notes: 'Coupe-file',
      openingHours: 'Tu-Su 09:00-18:00',
      bookingRef: 'AB12',
      bookingUrl: 'https://billets.test',
      durationMin: 120,
      photoUrl: '/p/1',
      visit,
      weatherDate: days[1]!.date,
      about: { name: 'Musée du Louvre', lat: 48.8606, lng: 2.3376, osm: 'N1000' },
    });
  });

  it('entité Wikidata connue : référence, avec nom et position ; idée : « Idée », météo du jour', () => {
    const info = stepInfo(makeStep({ dayId: null, wikidata: 'Q19675', osmRef: null }), days);
    expect(info.category).toBe('Musée · Idée');
    expect(info.weatherDate).toBeNull();
    expect(info.visit).toBeNull();
    // Nom et position joints : repli de l'API si l'entité est introuvable.
    expect(info.about).toEqual({
      ref: 'Q19675',
      name: 'Musée du Louvre',
      lat: 48.8606,
      lng: 2.3376,
    });
  });

  it('référence OSM hors format : recherche sans informations pratiques', () => {
    expect(stepInfo(makeStep({ osmRef: 'node/12' }), days).about).toEqual({
      name: 'Musée du Louvre',
      lat: 48.8606,
      lng: 2.3376,
    });
  });

  it('étape sans position : ni recherche ni météo', () => {
    const info = stepInfo(makeStep({ lat: null, lng: null }), days);
    expect(info.about).toBeNull();
    expect(info.lat).toBeNull();
  });

  it('hébergement : catégorie « Hébergement », dates du séjour, météo à l’arrivée', () => {
    const info = stayInfo(makeStay({ address: 'Les Contamines', bookingRef: 'H-9' }));
    expect(info).toMatchObject({
      name: 'Chalet de Cotagne',
      type: 'hotel',
      category: 'Hébergement',
      address: 'Les Contamines',
      bookingRef: 'H-9',
      durationMin: null,
      weatherDate: '2026-07-10',
      about: { name: 'Chalet de Cotagne', lat: 45.88, lng: 6.31 },
    });
    expect(info.stay).toEqual({
      checkIn: 'Arrivée 10 juillet 2026 · 17:00',
      checkOut: 'Départ 12 juillet 2026 · 10:00',
    });
  });

  it('lieu d’Explorer : site, téléphone et horaires d’OSM ; référence Wikidata et OSM', () => {
    const info = poiInfo(
      makePoi({
        wikidata: 'Q1',
        phone: '01 02 03 04 05',
        website: 'https://madparis.fr',
        openingHours: 'Tu-Su 11:00-18:00',
      }),
    );
    expect(info).toMatchObject({
      name: 'Musée des Arts décoratifs',
      type: 'museum',
      category: 'Musée',
      website: 'https://madparis.fr',
      phone: '01 02 03 04 05',
      openingHours: 'Tu-Su 11:00-18:00',
      durationMin: null,
      photoUrl: null,
      // Nom et position joints à la référence : repli de l'API si l'entité est introuvable.
      about: {
        ref: 'Q1',
        name: 'Musée des Arts décoratifs',
        lat: expect.any(Number),
        lng: expect.any(Number),
        osm: 'N2001',
      },
    });
  });

  it('lieu sous un clic droit ou trouvé par la recherche : recherche par le nom', () => {
    const info = placeInfo({
      name: 'École',
      address: '12 rue X',
      type: 'other',
      osmRef: 'W42',
      lat: 48.86,
      lng: 2.34,
    });
    expect(info).toMatchObject({ category: 'Autre', address: '12 rue X' });
    expect(info.about).toEqual({ name: 'École', lat: 48.86, lng: 2.34, osm: 'W42' });
  });
});
