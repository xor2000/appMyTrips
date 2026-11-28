import { legColorVar, type Zone } from '@mytrips/core';
import type { LayerSpecification } from 'maplibre-gl';

/**
 * Zones de la carte (polygones, comme ceux de Google My Maps) : données GeoJSON et couches
 * WebGL des zones enregistrées et de la zone en cours de tracé ou de modification, et opérations
 * sur les sommets. Le branchement sur les événements de la carte est dans `TripMap.svelte`.
 */

/** Point `[longitude, latitude]`, comme en GeoJSON. */
export type LngLat = [number, number];
type Project = (p: LngLat) => { x: number; y: number };

/** Objets GeoJSON produits ici (sous-ensemble suffisant pour MapLibre). */
export type ZoneGeometry =
  | { type: 'Polygon'; coordinates: LngLat[][] }
  | { type: 'LineString'; coordinates: LngLat[] }
  | { type: 'Point'; coordinates: LngLat };
export interface ZoneFeature {
  type: 'Feature';
  properties: Record<string, string | number | boolean>;
  geometry: ZoneGeometry;
}
export interface ZoneFeatureCollection {
  type: 'FeatureCollection';
  features: ZoneFeature[];
}

/**
 * Outil de zone en cours sur la carte : tracé d'une nouvelle zone (clics successifs), ou
 * modification de la forme d'une zone existante (sommets glissés, points milieux pour en ajouter).
 */
export type ZoneTool =
  { kind: 'draw' } | { kind: 'reshape'; zoneId: string; label: string; points: LngLat[] };

export const ZONE_SOURCE = 'zones';
export const ZONE_FILL_LAYER = 'zones-fill';
export const ZONE_LINE_LAYER = 'zones-line';
export const DRAFT_SOURCE = 'zone-draft';
export const DRAFT_VERTEX_LAYER = 'zone-draft-vertex';
export const DRAFT_MIDPOINT_LAYER = 'zone-draft-midpoint';
/** Distance (pixels) sous laquelle un clic désigne un sommet existant. */
export const VERTEX_TOLERANCE_PX = 8;

/**
 * Copie d'un sommet : les données de la page sont des proxys Svelte, que MapLibre ne peut pas
 * transmettre à son worker (clonage structuré).
 */
const copy = (p: readonly [number, number]): LngLat => [p[0], p[1]];
const closed = (points: readonly LngLat[]): LngLat[] => [...points, points[0]!].map(copy);

/** Zones enregistrées : un polygone fermé par zone, couleur réelle (MapLibre ne lit pas le CSS). */
export function zoneFeatureCollection(
  zones: readonly Zone[],
  colorOf: (cssVar: string) => string,
  highlighted: string | null,
  /** Zone dont la forme est en cours de modification : dessinée par le brouillon, pas ici. */
  hidden: string | null = null,
): ZoneFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: zones
      .filter((z) => z.id !== hidden)
      .map((z) => ({
        type: 'Feature',
        properties: {
          id: z.id,
          color: colorOf(legColorVar(z.color)),
          opacity: z.opacity,
          highlighted: z.id === highlighted,
        },
        geometry: { type: 'Polygon', coordinates: [closed(z.points)] },
      })),
  };
}

/**
 * Zone en cours : contour (ligne qui suit le curseur pendant le tracé, polygone dès trois
 * sommets), sommets, et points milieux des côtés en modification de forme.
 */
export function draftFeatureCollection(
  points: readonly LngLat[],
  cursor: LngLat | null,
  editing: boolean,
): ZoneFeatureCollection {
  const features: ZoneFeature[] = [];
  const ring = cursor ? [...points, cursor] : [...points];
  if (points.length >= 3) {
    features.push({
      type: 'Feature',
      properties: { role: 'shape' },
      geometry: { type: 'Polygon', coordinates: [closed(ring)] },
    });
  } else if (ring.length >= 2) {
    features.push({
      type: 'Feature',
      properties: { role: 'shape' },
      geometry: { type: 'LineString', coordinates: ring.map(copy) },
    });
  }
  points.forEach((p, index) =>
    features.push({
      type: 'Feature',
      properties: { role: 'vertex', index, first: index === 0 },
      geometry: { type: 'Point', coordinates: copy(p) },
    }),
  );
  if (editing) {
    midpoints(points).forEach((p, index) =>
      features.push({
        type: 'Feature',
        properties: { role: 'midpoint', index },
        geometry: { type: 'Point', coordinates: p },
      }),
    );
  }
  return { type: 'FeatureCollection', features };
}

const distancePx = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Ajoute un sommet au tracé, sauf trop près du précédent : un double-clic (qui termine le tracé)
 * envoie aussi deux clics au même endroit.
 */
export function addDrawPoint(
  points: readonly LngLat[],
  p: LngLat,
  project: Project,
  tolerancePx: number,
): LngLat[] {
  const last = points.at(-1);
  if (last && distancePx(project(last), project(p)) <= tolerancePx) return [...points];
  return [...points, p];
}

/** Le clic `p` tombe-t-il sur le premier sommet, avec au moins trois sommets (zone fermée) ? */
export function closesRing(
  points: readonly LngLat[],
  p: LngLat,
  project: Project,
  tolerancePx: number,
): boolean {
  return points.length >= 3 && distancePx(project(points[0]!), project(p)) <= tolerancePx;
}

/** Milieu de chaque côté (le côté `i` va du sommet `i` au suivant, fermeture comprise). */
export function midpoints(points: readonly LngLat[]): LngLat[] {
  return points.map((p, i) => {
    const q = points[(i + 1) % points.length]!;
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  });
}

export function moveVertex(points: readonly LngLat[], index: number, p: LngLat): LngLat[] {
  return points.map((q, i) => (i === index ? p : q));
}

/** Insère `p` après le sommet `after` (sur le côté `after`). */
export function insertVertex(points: readonly LngLat[], after: number, p: LngLat): LngLat[] {
  return [...points.slice(0, after + 1), p, ...points.slice(after + 1)];
}

/** Retire un sommet ; une zone garde toujours au moins trois sommets. */
export function removeVertex(points: readonly LngLat[], index: number): LngLat[] {
  if (points.length <= 3) return [...points];
  return points.filter((_, i) => i !== index);
}

/** Couches des zones enregistrées : remplissage (opacité choisie) et contour. */
export function zoneLayers(): LayerSpecification[] {
  return [
    {
      id: ZONE_FILL_LAYER,
      type: 'fill',
      source: ZONE_SOURCE,
      paint: {
        'fill-color': ['get', 'color'],
        'fill-opacity': ['get', 'opacity'],
      },
    },
    {
      id: ZONE_LINE_LAYER,
      type: 'line',
      source: ZONE_SOURCE,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['get', 'highlighted'], 3.5, 2],
      },
    },
  ];
}

/** Couches de la zone en cours : contour pointillé, points milieux, sommets (le premier plus gros). */
export function draftLayers(color: string, ring: string): LayerSpecification[] {
  return [
    {
      id: 'zone-draft-fill',
      type: 'fill',
      source: DRAFT_SOURCE,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': color, 'fill-opacity': 0.2 },
    },
    {
      id: 'zone-draft-line',
      type: 'line',
      source: DRAFT_SOURCE,
      filter: ['==', ['get', 'role'], 'shape'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': color, 'line-width': 2, 'line-dasharray': [2, 1.5] },
    },
    {
      id: DRAFT_MIDPOINT_LAYER,
      type: 'circle',
      source: DRAFT_SOURCE,
      filter: ['==', ['get', 'role'], 'midpoint'],
      paint: {
        'circle-radius': 4,
        'circle-color': ring,
        'circle-opacity': 0.85,
        'circle-stroke-color': color,
        'circle-stroke-width': 1.5,
      },
    },
    {
      id: DRAFT_VERTEX_LAYER,
      type: 'circle',
      source: DRAFT_SOURCE,
      filter: ['==', ['get', 'role'], 'vertex'],
      paint: {
        'circle-radius': ['case', ['get', 'first'], 7, 5.5],
        'circle-color': ring,
        'circle-stroke-color': color,
        'circle-stroke-width': 2,
      },
    },
  ];
}
