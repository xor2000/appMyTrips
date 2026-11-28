import type { Zone } from '@mytrips/core';

interface ZoneRow {
  id: string;
  name: string;
  description: string;
  color: number;
  opacity: number;
  points: string;
}

/** Zones d'un voyage, dans l'ordre de création (les plus récentes dessinées au-dessus). */
export async function getZones(db: D1Database, tripId: string): Promise<Zone[]> {
  const { results } = await db
    .prepare(
      `SELECT id, name, description, color, opacity, points
       FROM zones WHERE trip_id = ? ORDER BY created_at, id`,
    )
    .bind(tripId)
    .all<ZoneRow>();
  return results.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    color: r.color,
    opacity: r.opacity,
    points: JSON.parse(r.points) as [number, number][],
  }));
}
