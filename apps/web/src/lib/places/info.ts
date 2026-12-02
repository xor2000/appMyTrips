import {
  STEP_TYPE_INFO,
  wikiRef,
  type Day,
  type LocalTime,
  type Place,
  type Poi,
  type Stay,
  type Step,
  type StepType,
} from '@mytrips/core';
import type { AboutQuery } from '#lib/api.ts';
import { formatPeriod } from '#lib/format.ts';

/**
 * Lieu décrit par la fiche « Informations », quelle que soit sa source (étape, idée, hébergement,
 * lieu d'Explorer, lieu sous un clic droit ou trouvé par la recherche). Seules les données réelles
 * du lieu y figurent ; ce que savent Wikipédia, Wikidata et OpenStreetMap est chargé par `about`.
 */
export interface PlaceInfoSubject {
  name: string;
  type: StepType;
  /** « Musée · J2 », « Hébergement »… */
  category: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  /** Notes saisies dans le voyage. */
  notes: string;
  openingHours: string | null;
  website: string | null;
  phone: string | null;
  bookingRef: string | null;
  bookingUrl: string | null;
  /** Durée prévue sur place (étape), en minutes. */
  durationMin: number | null;
  /** Photo ajoutée au lieu. */
  photoUrl: string | null;
  /** Hébergement : arrivée et départ. */
  stay?: { checkIn: string; checkOut: string };
  /** Visite planifiée (vérification des horaires). */
  visit: { date: string; start: LocalTime; end: LocalTime } | null;
  /** Jour mis en avant dans la météo (null : aujourd'hui). */
  weatherDate: string | null;
  /** Recherche Wikipédia / Wikidata / OSM ; null sans position ni référence. */
  about: AboutQuery | null;
}

/** `osm` seulement pour une référence au format attendu par l'API (`N123`, `W45`, `R6`). */
const withOsm = (query: AboutQuery, osmRef: string | null): AboutQuery =>
  osmRef && /^[NWR]\d{1,15}$/.test(osmRef) ? { ...query, osm: osmRef } : query;

/** Recherche du lieu : entité Wikidata si connue, sinon nom et position. */
function aboutQuery(
  ref: string | null,
  name: string,
  lat: number | null,
  lng: number | null,
  osmRef: string | null,
): AboutQuery | null {
  const at = lat !== null && lng !== null ? { name, lat, lng } : null;
  // Nom et position joints à la référence : l'API cherche par le nom si l'entité est introuvable.
  if (ref) return withOsm({ ref, ...at }, osmRef);
  return at ? withOsm(at, osmRef) : null;
}

const BLANK = {
  notes: '',
  openingHours: null,
  website: null,
  phone: null,
  bookingRef: null,
  bookingUrl: null,
  durationMin: null,
  photoUrl: null,
  visit: null,
  weatherDate: null,
} as const;

/** Étape ou idée du voyage. */
export function stepInfo(
  step: Step,
  days: readonly Day[],
  photoUrl: string | null = null,
  visit: PlaceInfoSubject['visit'] = null,
): PlaceInfoSubject {
  const index = step.dayId === null ? -1 : days.findIndex((d) => d.id === step.dayId);
  const context = step.dayId === null ? 'Idée' : index >= 0 ? `J${index + 1}` : null;
  const type = step.type ?? 'other';
  return {
    ...BLANK,
    name: step.name,
    type,
    category: [step.type ? STEP_TYPE_INFO[step.type].label : 'Lieu', context]
      .filter(Boolean)
      .join(' · '),
    address: step.address,
    lat: step.lat,
    lng: step.lng,
    notes: step.notes,
    openingHours: step.openingHours,
    bookingRef: step.bookingRef,
    bookingUrl: step.bookingUrl,
    durationMin: step.durationMin,
    photoUrl,
    visit,
    weatherDate: index >= 0 ? (days[index]?.date ?? null) : null,
    about: aboutQuery(step.wikidata ?? null, step.name, step.lat, step.lng, step.osmRef),
  };
}

/** Hébergement (marqueur « H »). */
export function stayInfo(stay: Stay): PlaceInfoSubject {
  return {
    ...BLANK,
    name: stay.name,
    type: 'hotel',
    category: 'Hébergement',
    address: stay.address,
    lat: stay.lat,
    lng: stay.lng,
    notes: stay.notes,
    bookingRef: stay.bookingRef,
    stay: {
      checkIn: `Arrivée ${formatPeriod(stay.checkInDate, stay.checkInDate)} · ${stay.checkInTime}`,
      checkOut: `Départ ${formatPeriod(stay.checkOutDate, stay.checkOutDate)} · ${stay.checkOutTime}`,
    },
    weatherDate: stay.checkInDate,
    about: aboutQuery(null, stay.name, stay.lat, stay.lng, null),
  };
}

/** Lieu d'« Explorer la zone » (ou incontournable), pas forcément dans le voyage. */
export function poiInfo(poi: Poi): PlaceInfoSubject {
  return {
    ...BLANK,
    name: poi.name,
    type: poi.stepType,
    category: STEP_TYPE_INFO[poi.stepType].label,
    // Incontournable : la ligne d'info (rang, description) n'est pas une adresse.
    address: poi.source === 'wikidata' ? null : poi.address,
    lat: poi.lat,
    lng: poi.lng,
    openingHours: poi.openingHours,
    website: poi.website,
    phone: poi.phone,
    about: aboutQuery(wikiRef(poi), poi.name, poi.lat, poi.lng, poi.osmRef),
  };
}

/** Lieu sous un clic droit, ou trouvé par « Rechercher ». */
export function placeInfo(place: Place): PlaceInfoSubject {
  return {
    ...BLANK,
    name: place.name,
    type: place.type,
    category: STEP_TYPE_INFO[place.type].label,
    address: place.address,
    lat: place.lat,
    lng: place.lng,
    about: aboutQuery(null, place.name, place.lat, place.lng, place.osmRef),
  };
}
