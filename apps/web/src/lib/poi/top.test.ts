import { describe, expect, it } from 'vitest';
import { topPlaceToPoi, wikivoyageUrl } from './top.ts';

describe('topPlaceToPoi', () => {
  it('incontournable vu comme un lieu de la découverte (référence Wikidata, rang en tête)', () => {
    const poi = topPlaceToPoi(
      {
        id: 'Q1',
        name: 'Basilique de Fourvière',
        description: 'basilique à Lyon',
        lat: 45.76,
        lng: 4.82,
        sitelinks: 80,
        unesco: true,
        stepType: 'monument',
      },
      0,
    );
    expect(poi).toEqual({
      id: 'wd:Q1',
      osmRef: null,
      name: 'Basilique de Fourvière',
      category: 'monument',
      stepType: 'monument',
      lat: 45.76,
      lng: 4.82,
      address: '1er · Patrimoine mondial · basilique à Lyon',
      openingHours: null,
      website: null,
      phone: null,
      cuisine: null,
      wikidata: 'Q1',
      wikipedia: null,
      source: 'wikidata',
    });
  });

  it('rang suivant, sans classement ni description', () => {
    const poi = topPlaceToPoi(
      {
        id: 'Q2',
        name: 'Parc',
        description: null,
        lat: 1,
        lng: 2,
        sitelinks: 5,
        unesco: false,
        stepType: 'park',
      },
      1,
    );
    expect(poi.address).toBe('2e');
    expect(poi.category).toBe('park');
  });
});

describe('wikivoyageUrl', () => {
  it('recherche du guide de la ville sur Wikivoyage en français', () => {
    expect(wikivoyageUrl('Lyon')).toBe(
      'https://fr.wikivoyage.org/w/index.php?search=Lyon&go=Consulter',
    );
    expect(wikivoyageUrl('Saint-Étienne & co')).toBe(
      'https://fr.wikivoyage.org/w/index.php?search=Saint-%C3%89tienne+%26+co&go=Consulter',
    );
  });
});
