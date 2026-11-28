import { z } from 'zod';
import { LEG_COLOR_COUNT } from '../leg/colors';
import { haversineM } from '../leg/geo';

/**
 * Zones : polygones dessinés sur la carte d'un voyage (quartier à éviter, secteur à explorer…),
 * comme les polygones de Google My Maps. Une zone appartient au voyage entier (visible quel que
 * soit le jour affiché).
 */

/** Nombre maximal de sommets d'une zone. */
export const ZONE_MAX_POINTS = 500;
/**
 * Nombre maximal de zones par voyage : toutes sont lues (et leurs sommets décodés) à chaque
 * chargement du voyage, avec 10 ms de CPU par requête sur le Worker gratuit.
 */
export const ZONE_MAX_PER_TRIP = 100;
/** Opacité du remplissage par défaut (le contour reste opaque). */
export const ZONE_OPACITY_DEFAULT = 0.35;
export const ZONE_OPACITY_MIN = 0.1;
export const ZONE_OPACITY_MAX = 0.8;

/** Sommet d'une zone : `[longitude, latitude]`, dans l'ordre de GeoJSON. */
const ZonePoint = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

/** Sommets d'une zone, sans répéter le premier à la fin : au moins trois sommets distincts. */
const ZonePoints = z
  .array(ZonePoint)
  .min(3)
  .max(ZONE_MAX_POINTS)
  .refine((points) => new Set(points.map(([lng, lat]) => `${lng},${lat}`)).size >= 3, {
    message: 'Au moins trois sommets distincts',
  });

const fields = {
  name: z.string().trim().min(1, 'Titre obligatoire').max(200),
  description: z.string().max(5000),
  /** Rang dans la palette des trajets (0 à 7). */
  color: z
    .number()
    .int()
    .min(0)
    .max(LEG_COLOR_COUNT - 1),
  opacity: z.number().min(ZONE_OPACITY_MIN).max(ZONE_OPACITY_MAX),
  points: ZonePoints,
};

/** Création d'une zone. */
export const ZoneCreate = z.object({
  name: fields.name,
  description: fields.description.default(''),
  color: fields.color.default(0),
  opacity: fields.opacity.default(ZONE_OPACITY_DEFAULT),
  points: fields.points,
});
export type ZoneCreate = z.infer<typeof ZoneCreate>;

/** Modification d'une zone : titre, description, couleur, opacité ou forme. */
export const ZonePatch = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Aucune modification');
export type ZonePatch = z.infer<typeof ZonePatch>;

/** Zone telle que renvoyée par l'API. */
export interface Zone {
  id: string;
  name: string;
  description: string;
  color: number;
  opacity: number;
  points: [number, number][];
}

/** Rayon équatorial (WGS 84), celui des calculs d'aire usuels (Turf, My Maps). */
const EARTH_RADIUS_M = 6_378_137;
const rad = (d: number) => (d * Math.PI) / 180;

/**
 * Aire d'une zone en mètres carrés, sur la sphère (formule de Chamberlain et Duquette, celle de
 * Turf) ; indépendante du sens de parcours.
 */
export function zoneAreaM2(points: readonly (readonly [number, number])[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [lng1, lat1] = points[i]!;
    const [lng2, lat2] = points[(i + 1) % points.length]!;
    sum += rad(lng2 - lng1) * (2 + Math.sin(rad(lat1)) + Math.sin(rad(lat2)));
  }
  return Math.abs((sum * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

/** Périmètre d'une zone en mètres (côté de fermeture compris). */
export function zonePerimeterM(points: readonly (readonly [number, number])[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const [lng1, lat1] = points[i]!;
    const [lng2, lat2] = points[(i + 1) % points.length]!;
    total += haversineM({ lat: lat1, lng: lng1 }, { lat: lat2, lng: lng2 });
  }
  return total;
}
