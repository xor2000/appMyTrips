import { describe, expect, it } from 'vitest';
import { makePoi } from '#lib/test/fixtures.ts';
import { groupPoisByCategory, poiCounts, poiStepInput, sameView } from './explore.ts';

describe('poiStepInput', () => {
  it('pré-remplit l’étape : nom, type, point, adresse, horaires, référence OSM', () => {
    const poi = makePoi({
      address: '107 Rue de Rivoli, 75001 Paris',
      openingHours: 'Tu-Su 11:00-18:00',
    });
    expect(poiStepInput(poi, 'd2')).toEqual({
      dayId: 'd2',
      type: 'museum',
      name: 'Musée des Arts décoratifs',
      lat: 48.863,
      lng: 2.333,
      address: '107 Rue de Rivoli, 75001 Paris',
      openingHours: 'Tu-Su 11:00-18:00',
      osmRef: 'N2001',
      wikidata: null,
      notes: '',
    });
  });

  it('garde l’entité Wikidata (première valeur valide du tag OSM)', () => {
    expect(poiStepInput(makePoi({ wikidata: 'Q19675' }), null).wikidata).toBe('Q19675');
    expect(poiStepInput(makePoi({ wikidata: 'Q1;Q2' }), null).wikidata).toBe('Q1');
    expect(poiStepInput(makePoi({ wikidata: 'pas un Q' }), null).wikidata).toBeNull();
  });

  it('met le site, le téléphone et la cuisine dans les notes', () => {
    const poi = makePoi({
      website: 'https://madparis.fr',
      phone: '+33 1 44 55 57 50',
      cuisine: 'french;bistro',
    });
    expect(poiStepInput(poi, null).notes).toBe(
      'Site : https://madparis.fr\nTél. : +33 1 44 55 57 50\nCuisine : french, bistro',
    );
    expect(poiStepInput(poi, null).dayId).toBeNull();
  });

  it('incontournable : sans adresse (sa ligne d’info n’en est pas une)', () => {
    const poi = makePoi({
      source: 'wikidata',
      address: '1er · Patrimoine mondial',
      wikidata: 'Q1',
    });
    expect(poiStepInput(poi, null).address).toBeNull();
  });

  it('tronque des horaires trop longs pour le schéma d’étape', () => {
    const poi = makePoi({ openingHours: 'x'.repeat(600) });
    expect(poiStepInput(poi, null).openingHours).toHaveLength(500);
  });
});

describe('poiCounts', () => {
  it('compte les lieux par catégorie', () => {
    const counts = poiCounts([
      makePoi({ id: 'a' }),
      makePoi({ id: 'b' }),
      makePoi({ id: 'c', category: 'cafe', stepType: 'cafe' }),
    ]);
    expect(counts.get('museum')).toBe(2);
    expect(counts.get('cafe')).toBe(1);
    expect(counts.get('park')).toBeUndefined();
  });
});

describe('sameView', () => {
  const view = { bbox: { west: 2.3, south: 48.84, east: 2.38, north: 48.88 }, zoom: 13 };

  it('même vue à l’arrondi près, ou après un léger redimensionnement de la carte', () => {
    expect(sameView(view, { ...view, bbox: { ...view.bbox, west: 2.3000001 } })).toBe(true);
    // Barre de défilement apparue : la zone perd quelques pixels sur un bord.
    expect(sameView(view, { ...view, bbox: { ...view.bbox, east: 2.378 } })).toBe(true);
    expect(sameView(view, null)).toBe(false);
  });

  it('vue changée : zoom d’au moins un demi-niveau, ou centre décalé de plus de 15 %', () => {
    expect(sameView(view, { ...view, zoom: 13.5 })).toBe(false);
    expect(sameView(view, { ...view, zoom: 13.2 })).toBe(true);
    // Décalage de 0,016° vers l'est sur une zone large de 0,08° : 20 %.
    const shifted = { west: 2.316, south: 48.84, east: 2.396, north: 48.88 };
    expect(sameView(view, { ...view, bbox: shifted })).toBe(false);
  });
});

describe('groupPoisByCategory (résultats de l’explorateur, par catégorie)', () => {
  const louvre = makePoi({ id: 'm1', name: 'Louvre' });
  const orsay = makePoi({ id: 'm2', name: 'Orsay' });
  const kitsune = makePoi({ id: 'c1', name: 'Kitsuné', category: 'cafe', stepType: 'cafe' });
  const tuileries = makePoi({ id: 'p1', name: 'Tuileries', category: 'park', stepType: 'park' });

  it('groupes dans l’ordre des catégories de la découverte, sans groupe vide', () => {
    const groups = groupPoisByCategory([tuileries, louvre, kitsune, orsay]);
    expect(groups.map((g) => g.category)).toEqual(['cafe', 'museum', 'park']);
  });

  it('dans un groupe, l’ordre de classement est gardé', () => {
    const groups = groupPoisByCategory([orsay, kitsune, louvre]);
    expect(groups.find((g) => g.category === 'museum')?.pois.map((p) => p.name)).toEqual([
      'Orsay',
      'Louvre',
    ]);
  });

  it('aucun lieu : aucun groupe', () => {
    expect(groupPoisByCategory([])).toEqual([]);
  });
});
