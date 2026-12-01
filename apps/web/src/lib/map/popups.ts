import type { PlaceWeather } from '#lib/weather/openMeteo.ts';
import {
  LEG_MODE_INFO,
  STEP_TYPE_INFO,
  type Day,
  type Leg,
  type Place,
  type Poi,
  type Stay,
  type Step,
  type StepType,
  type Zone,
  legColorVar,
  zoneAreaM2,
  zonePerimeterM,
} from '@mytrips/core';
import { formatArea, formatDistance, formatDuration, formatPeriod } from '#lib/format.ts';
import { legSourceLabel } from '#lib/legs/legs.ts';
import type { MapPoint } from './points';

/**
 * Ce que montre une popup de la carte : marqueur d'étape ou d'idée, tracé de trajet, lieu découvert,
 * lieu sous un clic droit (géocodage inverse), zone dessinée (au point cliqué).
 */
export type PopupTarget =
  | { kind: 'step'; point: MapPoint }
  | { kind: 'leg'; key: string }
  | { kind: 'poi'; poi: Poi }
  | { kind: 'place'; place: Place }
  | { kind: 'zone'; zoneId: string };

/**
 * Élément choisi dans la colonne, à cadrer sur la carte : clé de point, de paire, id d'un lieu de la
 * découverte, ou résultat de « Rechercher » (lieu trouvé, sans marqueur sur la carte).
 */
export type FocusTarget =
  | { kind: 'step'; key: string }
  | { kind: 'leg'; key: string }
  | { kind: 'poi'; id: string }
  | { kind: 'place'; place: Place };

/** Bouton d'une popup de la carte. */
export interface PopupAction {
  label: string;
  icon: 'edit' | 'shape' | 'trash' | 'plus' | 'ideas' | 'info';
  /**
   * Style : plein (action principale), danger (suppression), doux (consultation) ; à filet
   * par défaut.
   */
  tone?: 'primary' | 'danger' | 'soft';
  run: () => void;
}

/**
 * Contenu d'une popup de la carte, sur le modèle des popups de la maquette de référence
 * (`buildPoiPopup`, `buildRoutePopup`, `buildDiscoverPopup`) : catégorie colorée, nom, notes,
 * ligne d'infos avec pastille, actions.
 */
export interface MapPopupContent {
  kind: 'step' | 'stay' | 'leg' | 'poi' | 'zone';
  /** « Musée · J1 », « Voiture · J1 », « Musée ». */
  category: string;
  /** Icône du type, à gauche du nom (étapes, idées, lieux découverts, clic droit). */
  icon?: StepType;
  /** Source des données, en petit sous les notes (« OpenStreetMap »…). */
  source?: string;
  /** Variable CSS de la couleur de la catégorie. */
  color: string;
  title: string;
  /** Adresse, sous le nom et avant les notes (étape ou idée). */
  address?: string;
  /** URL de la photo du lieu, en tête de la popup. */
  photo?: string;
  /** Météo et qualité de l'air du lieu, chargées à l'ouverture (Open-Meteo). */
  weather?: () => Promise<PlaceWeather | null>;
  notes: string;
  /** Infos séparées par « · » (distance, durée). */
  meta: string[];
  chip: { label: string; check: boolean } | null;
  actions: PopupAction[];
}

const join = (...parts: (string | null)[]) => parts.filter((p) => p).join(' · ');

/**
 * Les trois actions d'un lieu du voyage, à la même place dans toutes les info-bulles : Modifier,
 * Supprimer, Informations ; en lecture seule, Informations seulement.
 */
function placeActions(
  canEdit: boolean,
  handlers: { edit: () => void; remove: () => void; info: () => void },
): PopupAction[] {
  const info: PopupAction = {
    label: 'Informations',
    icon: 'info',
    tone: 'soft',
    run: handlers.info,
  };
  if (!canEdit) return [info];
  return [
    { label: 'Modifier', icon: 'edit', run: handlers.edit },
    { label: 'Supprimer', icon: 'trash', tone: 'danger', run: handlers.remove },
    info,
  ];
}

/**
 * Étape ou idée, comme la popup du clic droit : « type · jour », icône du type et nom, adresse,
 * notes, Modifier, Supprimer et Informations.
 */
export function stepPopupContent(
  step: Step,
  days: readonly Day[],
  canEdit: boolean,
  handlers: {
    edit: (stepId: string) => void;
    remove: (stepId: string) => void;
    info: (stepId: string) => void;
  },
  photoUrl?: string | null,
): MapPopupContent {
  const index = step.dayId === null ? -1 : days.findIndex((d) => d.id === step.dayId);
  const context = step.dayId === null ? 'Idée' : index >= 0 ? `J${index + 1}` : null;
  return {
    kind: 'step',
    category: join(step.type ? STEP_TYPE_INFO[step.type].label : 'Lieu', context),
    color: step.type ? STEP_TYPE_INFO[step.type].color : '--type-transport',
    ...(step.type ? { icon: step.type } : {}),
    title: step.name,
    ...(step.address ? { address: step.address } : {}),
    ...(photoUrl ? { photo: photoUrl } : {}),
    notes: step.notes,
    meta: [],
    chip: null,
    actions: placeActions(canEdit, {
      edit: () => handlers.edit(step.id),
      remove: () => handlers.remove(step.id),
      info: () => handlers.info(step.id),
    }),
  };
}

/**
 * Hébergement (marqueur « H ») : nom, adresse, arrivée et départ, notes ; Modifier (fenêtre du
 * séjour), Supprimer et Informations.
 */
export function stayPopupContent(
  stay: Stay,
  canEdit: boolean,
  handlers: {
    edit: (stayId: string) => void;
    remove: (stayId: string) => void;
    info: (stayId: string) => void;
  },
): MapPopupContent {
  return {
    kind: 'stay',
    category: 'Hébergement',
    color: '--type-hotel',
    icon: 'hotel',
    title: stay.name,
    ...(stay.address ? { address: stay.address } : {}),
    notes: stay.notes,
    meta: [
      `Arrivée ${formatPeriod(stay.checkInDate, stay.checkInDate)} · ${stay.checkInTime}`,
      `Départ ${formatPeriod(stay.checkOutDate, stay.checkOutDate)} · ${stay.checkOutTime}`,
    ],
    chip: null,
    actions: placeActions(canEdit, {
      edit: () => handlers.edit(stay.id),
      remove: () => handlers.remove(stay.id),
      info: () => handlers.info(stay.id),
    }),
  };
}

/** Trajet : « mode · jour », départ → arrivée, distance · durée, origine des valeurs en pastille. */
export function legPopupContent(
  leg: Leg,
  /** Variable CSS de la couleur du trajet (celle de son tracé). */
  color: string,
  names: { from: string; to: string },
  dayLabel: string | null,
  canEdit: boolean,
  handlers: { edit: (legId: string) => void; remove: (legId: string) => void },
): MapPopupContent {
  const source = legSourceLabel(leg);
  return {
    kind: 'leg',
    category: join(LEG_MODE_INFO[leg.mode].label, dayLabel),
    color,
    title: `${names.from} → ${names.to}`,
    notes: leg.summary ?? '',
    meta: [
      ...(leg.distanceM !== null ? [formatDistance(leg.distanceM)] : []),
      formatDuration(leg.durationMin),
    ],
    chip: source === 'routeur' ? null : { label: source, check: false },
    actions: canEdit
      ? [
          { label: 'Modifier', icon: 'edit', run: () => handlers.edit(leg.id) },
          {
            label: 'Supprimer',
            icon: 'trash',
            tone: 'danger',
            run: () => handlers.remove(leg.id),
          },
        ]
      : [],
  };
}

/**
 * Actions d'un lieu hors du voyage (découverte, clic droit, recherche) : l'ajouter (fenêtre du
 * lieu préremplie) ou l'ajouter aux idées ; une fois ajouté, modifier ou supprimer l'étape. Dans
 * tous les cas, ses informations.
 */
export interface AddPlaceHandlers {
  add: () => void;
  addToIdeas: () => void;
  edit: () => void;
  remove: () => void;
  info: () => void;
}

/**
 * Popup d'un lieu à ajouter : type en couleur, icône et nom, adresse, source en petit ; Ajouter…,
 * Aux idées et Informations (Modifier, Supprimer et Informations une fois ajouté).
 */
function addablePlaceContent(
  place: { stepType: StepType; name: string; address: string | null },
  source: string | null,
  added: boolean,
  canEdit: boolean,
  handlers: AddPlaceHandlers,
): MapPopupContent {
  const actions: PopupAction[] =
    added || !canEdit
      ? placeActions(canEdit, handlers)
      : [
          { label: 'Ajouter…', icon: 'plus', tone: 'primary', run: handlers.add },
          { label: 'Aux idées', icon: 'ideas', run: handlers.addToIdeas },
          { label: 'Informations', icon: 'info', tone: 'soft', run: handlers.info },
        ];
  return {
    kind: 'poi',
    category: STEP_TYPE_INFO[place.stepType].label,
    icon: place.stepType,
    ...(source ? { source } : {}),
    color: STEP_TYPE_INFO[place.stepType].color,
    title: place.name,
    notes: place.address ?? '',
    meta: [],
    chip: added ? { label: 'Déjà ajouté', check: true } : null,
    actions,
  };
}

/**
 * Lieu de la découverte : type, icône et nom, adresse, source. Pas encore dans le voyage :
 * « Ajouter… » et « Aux idées » ; déjà ajouté : pastille cochée, « Modifier » et « Supprimer » ;
 * toujours « Informations ».
 */
export function poiPopupContent(
  poi: Poi,
  added: boolean,
  canEdit: boolean,
  handlers: AddPlaceHandlers,
): MapPopupContent {
  const source =
    poi.source === 'geoapify'
      ? 'Geoapify · OpenStreetMap'
      : poi.source === 'wikidata'
        ? 'Wikidata'
        : 'OpenStreetMap';
  return addablePlaceContent(poi, source, added, canEdit, handlers);
}

/**
 * Lieu sous un clic droit : celui du géocodage inverse (Photon), placé au point cliqué (« ici ») ;
 * rien trouvé ou Photon injoignable : un point sans nom.
 */
export function placeAtPoint(found: Place | null, point: { lat: number; lng: number }): Place {
  return found
    ? { ...found, ...point }
    : { name: 'Point sur la carte', address: null, type: 'other', osmRef: null, ...point };
}

/** Clic droit sur la carte : même popup qu'un lieu découvert, sans source pour un point sans lieu. */
export function placePopupContent(
  place: Place,
  added: boolean,
  canEdit: boolean,
  handlers: AddPlaceHandlers,
): MapPopupContent {
  return addablePlaceContent(
    { stepType: place.type, name: place.name, address: place.address },
    place.osmRef ? 'OpenStreetMap' : null,
    added,
    canEdit,
    handlers,
  );
}

/**
 * Zone dessinée, comme la fiche d'un polygone de My Maps : titre, description, aire et périmètre,
 * Modifier (titre, description, couleur), Modifier la forme (sommets) et Supprimer.
 */
export function zonePopupContent(
  zone: Zone,
  canEdit: boolean,
  handlers: {
    edit: (zoneId: string) => void;
    reshape: (zoneId: string) => void;
    remove: (zoneId: string) => void;
  },
): MapPopupContent {
  return {
    kind: 'zone',
    category: 'Zone',
    color: legColorVar(zone.color),
    title: zone.name,
    notes: zone.description,
    meta: [formatArea(zoneAreaM2(zone.points)), formatDistance(zonePerimeterM(zone.points))],
    chip: null,
    actions: canEdit
      ? [
          { label: 'Modifier', icon: 'edit', run: () => handlers.edit(zone.id) },
          { label: 'Modifier la forme', icon: 'shape', run: () => handlers.reshape(zone.id) },
          {
            label: 'Supprimer',
            icon: 'trash',
            tone: 'danger',
            run: () => handlers.remove(zone.id),
          },
        ]
      : [],
  };
}
