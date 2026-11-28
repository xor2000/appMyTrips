import { ZONE_MAX_PER_TRIP, ZoneCreate, ZonePatch } from '@mytrips/core';
import type { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getSnapshot } from '../db/trips';
import {
  access,
  now,
  parseBody,
  requireVersion,
  versionConflict,
  writeWithVersion,
  type TripsEnv,
} from './shared';

/** Voyage complet après une écriture (une zone ne touche ni aux étapes ni aux trajets). */
async function snapshot(c: Context<TripsEnv>, status: 200 | 201 = 200) {
  return c.json(await getSnapshot(c.env.DB, c.req.param('id') ?? '', c.get('role')), status);
}

/** La zone :zoneId appartient-elle au voyage :id ? */
async function zoneExists(db: D1Database, tripId: string, zoneId: string) {
  const row = await db
    .prepare('SELECT 1 FROM zones WHERE id = ? AND trip_id = ?')
    .bind(zoneId, tripId)
    .first();
  return row !== null;
}

/**
 * Taille maximale d'un corps : 500 sommets et 5000 caractères de description tiennent largement ;
 * au-delà, la requête est refusée avant d'être lue et validée.
 */
const zoneBody = bodyLimit({
  maxSize: 64 * 1024,
  onError: (c) => c.json({ error: 'too_large' }, 413),
});

/** Routes des zones (polygones de la carte), montées sur le routeur des voyages. */
export function registerZoneRoutes(trips: Hono<TripsEnv>) {
  trips.post('/:id/zones', access('write'), zoneBody, async (c) => {
    const id = c.req.param('id');
    const db = c.env.DB;
    const body = await parseBody(c, ZoneCreate);
    if ('error' in body) return body.error;
    const expected = requireVersion(c);
    if (expected instanceof Response) return expected;
    const count = await db
      .prepare('SELECT COUNT(*) AS n FROM zones WHERE trip_id = ?')
      .bind(id)
      .first<{ n: number }>();
    if ((count?.n ?? 0) >= ZONE_MAX_PER_TRIP) return c.json({ error: 'too_many_zones' }, 400);
    const z = body.data;
    const ts = now();

    const ok = await writeWithVersion(db, id, expected, null, (guard, g) => [
      db
        .prepare(
          `INSERT INTO zones (id, trip_id, name, description, color, opacity, points, created_at,
             updated_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${guard}`,
        )
        .bind(
          crypto.randomUUID(),
          id,
          z.name,
          z.description,
          z.color,
          z.opacity,
          JSON.stringify(z.points),
          ts,
          ts,
          ...g,
        ),
    ]);
    if (!ok) return versionConflict(c, id);
    return snapshot(c, 201);
  });

  trips.patch('/:id/zones/:zoneId', access('write'), zoneBody, async (c) => {
    const id = c.req.param('id');
    const db = c.env.DB;
    const body = await parseBody(c, ZonePatch);
    if ('error' in body) return body.error;
    const expected = requireVersion(c);
    if (expected instanceof Response) return expected;
    const zoneId = c.req.param('zoneId');
    if (!(await zoneExists(db, id, zoneId))) return c.json({ error: 'not_found' }, 404);

    const p = body.data;
    const values = {
      name: p.name,
      description: p.description,
      color: p.color,
      opacity: p.opacity,
      points: p.points === undefined ? undefined : JSON.stringify(p.points),
    };
    const keys = (Object.keys(values) as (keyof typeof values)[]).filter(
      (k) => values[k] !== undefined,
    );
    const set = [...keys.map((k) => `${k} = ?`), 'updated_at = ?'].join(', ');

    const ok = await writeWithVersion(db, id, expected, null, (guard, g) => [
      db
        .prepare(`UPDATE zones SET ${set} WHERE id = ? AND trip_id = ? AND ${guard}`)
        .bind(...keys.map((k) => values[k]), now(), zoneId, id, ...g),
    ]);
    if (!ok) return versionConflict(c, id);
    return snapshot(c);
  });

  trips.delete('/:id/zones/:zoneId', access('write'), async (c) => {
    const id = c.req.param('id');
    const db = c.env.DB;
    const expected = requireVersion(c);
    if (expected instanceof Response) return expected;
    const zoneId = c.req.param('zoneId');
    if (!(await zoneExists(db, id, zoneId))) return c.json({ error: 'not_found' }, 404);

    const ok = await writeWithVersion(db, id, expected, null, (guard, g) => [
      db
        .prepare(`DELETE FROM zones WHERE id = ? AND trip_id = ? AND ${guard}`)
        .bind(zoneId, id, ...g),
    ]);
    if (!ok) return versionConflict(c, id);
    return snapshot(c);
  });
}
