import { env } from 'cloudflare:test';
import { ZONE_MAX_PER_TRIP } from '@mytrips/core';
import { describe, expect, it } from 'vitest';
import { ALICE, CAROL, MALLORY, addMember, call, createTrip } from './helpers';

const POINTS = [
  [4.3, 50.84],
  [4.32, 50.84],
  [4.32, 50.86],
  [4.3, 50.86],
];
const EVITER = { name: 'Éviter', description: 'Travaux', color: 3, opacity: 0.5, points: POINTS };

const zonesPath = (tripId: string) => `/api/trips/${tripId}/zones`;

describe('zones', () => {
  it('un voyage neuf n’a aucune zone', async () => {
    const t = await createTrip();
    expect(t.zones).toEqual([]);
    const got = await call(ALICE, 'GET', `/api/trips/${t.trip.id}`);
    expect(got.body.zones).toEqual([]);
  });

  it('ajoute une zone (valeurs par défaut) et incrémente la version', async () => {
    const t = await createTrip();
    const res = await call(
      ALICE,
      'POST',
      zonesPath(t.trip.id),
      { name: 'Quartier', points: POINTS },
      { 'if-match': '1' },
    );
    expect(res.status).toBe(201);
    expect(res.body.trip.version).toBe(2);
    expect(res.body.zones).toHaveLength(1);
    expect(res.body.zones[0]).toMatchObject({
      name: 'Quartier',
      description: '',
      color: 0,
      opacity: 0.35,
      points: POINTS,
    });
    expect(typeof res.body.zones[0].id).toBe('string');
  });

  it('modifie le titre, la description, la couleur, l’opacité puis la forme', async () => {
    const t = await createTrip();
    const created = await call(ALICE, 'POST', zonesPath(t.trip.id), EVITER, { 'if-match': '1' });
    const zoneId = created.body.zones[0].id;
    const patched = await call(
      ALICE,
      'PATCH',
      `${zonesPath(t.trip.id)}/${zoneId}`,
      { name: 'À éviter', description: '', color: 5, opacity: 0.2 },
      { 'if-match': '2' },
    );
    expect(patched.status).toBe(200);
    expect(patched.body.zones[0]).toMatchObject({
      name: 'À éviter',
      description: '',
      color: 5,
      opacity: 0.2,
      points: POINTS,
    });
    const shape = [...POINTS, [4.29, 50.85]];
    const reshaped = await call(
      ALICE,
      'PATCH',
      `${zonesPath(t.trip.id)}/${zoneId}`,
      { points: shape },
      { 'if-match': '3' },
    );
    expect(reshaped.body.zones[0]).toMatchObject({ name: 'À éviter', points: shape });
    expect(reshaped.body.trip.version).toBe(4);
  });

  it('supprime une zone', async () => {
    const t = await createTrip();
    const created = await call(ALICE, 'POST', zonesPath(t.trip.id), EVITER, { 'if-match': '1' });
    const zoneId = created.body.zones[0].id;
    const res = await call(ALICE, 'DELETE', `${zonesPath(t.trip.id)}/${zoneId}`, undefined, {
      'if-match': '2',
    });
    expect(res.status).toBe(200);
    expect(res.body.zones).toEqual([]);
  });

  it('refuse une zone invalide (400) sans rien écrire', async () => {
    const t = await createTrip();
    const res = await call(
      ALICE,
      'POST',
      zonesPath(t.trip.id),
      { ...EVITER, points: POINTS.slice(0, 2) },
      { 'if-match': '1' },
    );
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid');
    const got = await call(ALICE, 'GET', `/api/trips/${t.trip.id}`);
    expect(got.body.trip.version).toBe(1);
  });

  it('exige If-Match (428) et refuse une version périmée (409)', async () => {
    const t = await createTrip();
    const none = await call(ALICE, 'POST', zonesPath(t.trip.id), EVITER);
    expect(none.status).toBe(428);
    const stale = await call(ALICE, 'POST', zonesPath(t.trip.id), EVITER, { 'if-match': '7' });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ error: 'version_conflict', version: 1 });
  });

  it('un lecteur voit les zones mais ne peut pas en ajouter (403) ; un inconnu reçoit 404', async () => {
    const t = await createTrip();
    await call(ALICE, 'POST', zonesPath(t.trip.id), EVITER, { 'if-match': '1' });
    await addMember(t.trip.id, CAROL, 'viewer');
    const seen = await call(CAROL, 'GET', `/api/trips/${t.trip.id}`);
    expect(seen.body.zones).toHaveLength(1);
    const res = await call(CAROL, 'POST', zonesPath(t.trip.id), EVITER, { 'if-match': '2' });
    expect(res.status).toBe(403);
    const stranger = await call(MALLORY, 'POST', zonesPath(t.trip.id), EVITER, {
      'if-match': '2',
    });
    expect(stranger.status).toBe(404);
    const zoneId = seen.body.zones[0].id;
    for (const user of [CAROL, MALLORY]) {
      const patch = await call(
        user,
        'PATCH',
        `${zonesPath(t.trip.id)}/${zoneId}`,
        { name: 'X' },
        { 'if-match': '2' },
      );
      expect(patch.status).toBe(user === CAROL ? 403 : 404);
      const del = await call(user, 'DELETE', `${zonesPath(t.trip.id)}/${zoneId}`, undefined, {
        'if-match': '2',
      });
      expect(del.status).toBe(user === CAROL ? 403 : 404);
    }
    const after = await call(ALICE, 'GET', `/api/trips/${t.trip.id}`);
    expect(after.body.zones[0].name).toBe('Éviter');
  });

  it(`au plus ${ZONE_MAX_PER_TRIP} zones par voyage (400 too_many_zones, sans écriture)`, async () => {
    const t = await createTrip();
    // Remplissage direct : 100 appels à l'API seraient lents.
    const ts = new Date().toISOString();
    await env.DB.batch(
      Array.from({ length: ZONE_MAX_PER_TRIP }, () =>
        env.DB.prepare(
          `INSERT INTO zones (id, trip_id, name, points, created_at, updated_at)
           VALUES (?, ?, 'Z', ?, ?, ?)`,
        ).bind(crypto.randomUUID(), t.trip.id, JSON.stringify(POINTS), ts, ts),
      ),
    );
    const res = await call(ALICE, 'POST', zonesPath(t.trip.id), EVITER, { 'if-match': '1' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('too_many_zones');
    const got = await call(ALICE, 'GET', `/api/trips/${t.trip.id}`);
    expect(got.body.trip.version).toBe(1);
    expect(got.body.zones).toHaveLength(ZONE_MAX_PER_TRIP);
  });

  it('refuse un corps de plus de 64 Ko (413)', async () => {
    const t = await createTrip();
    const res = await call(
      ALICE,
      'POST',
      zonesPath(t.trip.id),
      { ...EVITER, description: 'x'.repeat(70_000) },
      { 'if-match': '1' },
    );
    expect(res.status).toBe(413);
    expect(res.body.error).toBe('too_large');
  });

  it('répond 404 pour une zone d’un autre voyage, sans la modifier', async () => {
    const a = await createTrip();
    const b = await createTrip();
    const created = await call(ALICE, 'POST', zonesPath(b.trip.id), EVITER, { 'if-match': '1' });
    const zoneId = created.body.zones[0].id;
    const patch = await call(
      ALICE,
      'PATCH',
      `${zonesPath(a.trip.id)}/${zoneId}`,
      { name: 'X' },
      { 'if-match': '1' },
    );
    expect(patch.status).toBe(404);
    const del = await call(ALICE, 'DELETE', `${zonesPath(a.trip.id)}/${zoneId}`, undefined, {
      'if-match': '1',
    });
    expect(del.status).toBe(404);
    const got = await call(ALICE, 'GET', `/api/trips/${b.trip.id}`);
    expect(got.body.zones[0].name).toBe('Éviter');
  });

  it('la suppression du voyage emporte ses zones', async () => {
    const t = await createTrip();
    await call(ALICE, 'POST', zonesPath(t.trip.id), EVITER, { 'if-match': '1' });
    const res = await call(ALICE, 'DELETE', `/api/trips/${t.trip.id}`);
    expect(res.status).toBe(204);
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM zones WHERE trip_id = ?')
      .bind(t.trip.id)
      .first<{ n: number }>();
    expect(left?.n).toBe(0);
  });
});
