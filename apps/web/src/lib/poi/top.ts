import type { Poi, PoiCategory, StepType, TopPlace } from '@mytrips/core';

/** Catégorie de la découverte d'un type d'incontournable (groupes, pastilles de la carte). */
const CATEGORY: Partial<Record<StepType, PoiCategory>> = {
  museum: 'museum',
  monument: 'monument',
  park: 'park',
};

/** Rang en toutes lettres courtes : « 1er », « 2e »… */
const rankLabel = (index: number) => (index === 0 ? '1er' : `${index + 1}e`);

/**
 * Incontournable vu comme un lieu de la découverte : mêmes lignes, popup, menu contextuel et
 * pastilles sur la carte. Identifiant `wd:Q123` (jamais confondu avec un lieu OSM) ; la ligne
 * affiche le rang, le classement UNESCO et la description Wikidata.
 */
export function topPlaceToPoi(place: TopPlace, index: number): Poi {
  return {
    id: `wd:${place.id}`,
    osmRef: null,
    name: place.name,
    category: CATEGORY[place.stepType] ?? 'attraction',
    stepType: place.stepType,
    lat: place.lat,
    lng: place.lng,
    address: [rankLabel(index), place.unesco && 'Patrimoine mondial', place.description]
      .filter(Boolean)
      .join(' · '),
    openingHours: null,
    website: null,
    phone: null,
    cuisine: null,
    wikidata: place.id,
    wikipedia: null,
    source: 'wikidata',
  };
}

/** Recherche du guide d'une ville sur Wikivoyage (article direct s'il existe). */
export function wikivoyageUrl(city: string): string {
  return `https://fr.wikivoyage.org/w/index.php?${new URLSearchParams({ search: city, go: 'Consulter' })}`;
}
