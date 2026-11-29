import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { ALICE, BOB, addMember, addStep, call, callRaw, createTrip } from './helpers';

/** Débuts de fichiers valides (signatures) : le contenu au-delà importe peu au Worker. */
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, 1,
  2, 3, 4,
]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 5, 6]);

async function tripWithStep() {
  const t = await createTrip();
  const snap = await addStep(t.trip.id, 1, {
    dayId: t.days[0].id,
    type: 'museum',
    name: 'Orsay',
    lat: 48.86,
    lng: 2.33,
  });
  return { tripId: t.trip.id as string, step: snap.steps[0], version: snap.trip.version as number };
}

/** Photos rangées dans D1 pour un voyage (table `step_photos`). */
async function storedPhotos(tripId: string) {
  const { results } = await env.DB.prepare(
    'SELECT step_id, photo_id FROM step_photos WHERE trip_id = ?',
  )
    .bind(tripId)
    .all<{ step_id: string; photo_id: string }>();
  return results;
}

const photoPath = (tripId: string, stepId: string) => `/api/trips/${tripId}/steps/${stepId}/photo`;

function upload(
  tripId: string,
  stepId: string,
  version: number,
  bytes: Uint8Array,
  type = 'image/webp',
  user = ALICE,
) {
  return callRaw(user, 'PUT', photoPath(tripId, stepId), bytes, {
    'content-type': type,
    'if-match': String(version),
  });
}

describe('photo d’un lieu (D1)', () => {
  it('envoi : l’étape reçoit un identifiant de photo, l’image est servie aux membres', async () => {
    const { tripId, step, version } = await tripWithStep();
    expect(step.photo).toBeNull();
    const res = await upload(tripId, step.id, version, WEBP);
    expect(res.status).toBe(200);
    expect(res.body.trip.version).toBe(version + 1);
    const photo = res.body.steps[0].photo as string;
    expect(photo).toMatch(/^[0-9a-f-]{36}$/);

    const img = await callRaw(ALICE, 'GET', `${photoPath(tripId, step.id)}/${photo}`);
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/webp');
    expect(img.headers.get('cache-control')).toContain('private');
    expect([...img.bytes!]).toEqual([...WEBP]);

    await addMember(tripId, BOB, 'viewer');
    expect((await callRaw(BOB, 'GET', `${photoPath(tripId, step.id)}/${photo}`)).status).toBe(200);
  });

  it('remplacement : nouvel identifiant, une seule image gardée en base', async () => {
    const { tripId, step, version } = await tripWithStep();
    const first = (await upload(tripId, step.id, version, WEBP)).body.steps[0].photo;
    const res = await upload(tripId, step.id, version + 1, JPEG, 'image/jpeg');
    const second = res.body.steps[0].photo;
    expect(second).not.toBe(first);
    expect(await storedPhotos(tripId)).toEqual([{ step_id: step.id, photo_id: second }]);
    const img = await callRaw(ALICE, 'GET', `${photoPath(tripId, step.id)}/${second}`);
    expect(img.headers.get('content-type')).toBe('image/jpeg');
    // L'ancien identifiant ne sert plus rien.
    expect((await callRaw(ALICE, 'GET', `${photoPath(tripId, step.id)}/${first}`)).status).toBe(
      404,
    );
  });

  it('retrait : photo à null et image supprimée', async () => {
    const { tripId, step, version } = await tripWithStep();
    const photo = (await upload(tripId, step.id, version, WEBP)).body.steps[0].photo;
    const res = await callRaw(ALICE, 'DELETE', photoPath(tripId, step.id), undefined, {
      'if-match': String(version + 1),
    });
    expect(res.status).toBe(200);
    expect(res.body.steps[0].photo).toBeNull();
    expect(photo).toBeTruthy();
    expect(await storedPhotos(tripId)).toEqual([]);
  });

  it('refuse : type non image, signature qui ne correspond pas, fichier trop gros', async () => {
    const { tripId, step, version } = await tripWithStep();
    expect((await upload(tripId, step.id, version, WEBP, 'text/plain')).status).toBe(415);
    expect((await upload(tripId, step.id, version, JPEG, 'image/webp')).status).toBe(400);
    const big = new Uint8Array(1024 * 1024 + 1);
    big.set(WEBP);
    expect((await upload(tripId, step.id, version, big)).status).toBe(413);
    const snap = await call(ALICE, 'GET', `/api/trips/${tripId}`);
    expect(snap.body.steps[0].photo).toBeNull();
  });

  it('droits et version : lecture seule 403, If-Match exigé 428, version périmée 409 sans objet orphelin', async () => {
    const { tripId, step, version } = await tripWithStep();
    await addMember(tripId, BOB, 'viewer');
    expect((await upload(tripId, step.id, version, WEBP, 'image/webp', BOB)).status).toBe(403);
    const noVersion = await callRaw(ALICE, 'PUT', photoPath(tripId, step.id), WEBP, {
      'content-type': 'image/webp',
    });
    expect(noVersion.status).toBe(428);
    expect((await upload(tripId, step.id, version + 5, WEBP)).status).toBe(409);
    expect(await storedPhotos(tripId)).toEqual([]);
    // Un voyage d'un autre : 404, même avec un identifiant d'étape valide.
    const other = await createTrip(BOB);
    expect((await upload(other.trip.id, step.id, 1, WEBP)).status).toBe(404);
  });

  it('un dossier n’a pas de photo (404)', async () => {
    const t = await createTrip();
    const snap = await addStep(t.trip.id, 1, { dayId: t.days[0].id, kind: 'group', name: 'D' });
    expect((await upload(t.trip.id, snap.steps[0].id, 2, WEBP)).status).toBe(404);
  });

  it('le voyage chargé ne contient pas les images (seulement leur identifiant)', async () => {
    const { tripId, step, version } = await tripWithStep();
    await upload(tripId, step.id, version, WEBP);
    const snap = await call(ALICE, 'GET', `/api/trips/${tripId}`);
    expect(Object.keys(snap.body.steps[0])).not.toContain('data');
    expect(JSON.stringify(snap.body).length).toBeLessThan(20_000);
  });

  it('dossier supprimé avec ses étapes : leurs images partent ; gardées, elles restent', async () => {
    const t = await createTrip();
    let snap = await addStep(t.trip.id, 1, { dayId: t.days[0].id, kind: 'group', name: 'G' });
    const group = snap.steps[0];
    snap = await addStep(t.trip.id, 2, {
      dayId: t.days[0].id,
      parentId: group.id,
      type: 'museum',
      name: 'Dedans',
      lat: 48,
      lng: 2,
    });
    const child = snap.steps.find((s: { name: string }) => s.name === 'Dedans');
    await upload(t.trip.id, child.id, 3, WEBP);
    const del = await call(
      ALICE,
      'DELETE',
      `/api/trips/${t.trip.id}/steps/${group.id}?children=delete`,
      undefined,
      { 'if-match': '4' },
    );
    expect(del.status).toBe(200);
    expect(await storedPhotos(t.trip.id)).toEqual([]);
  });

  it('suppression de l’étape ou du voyage : les images partent aussi', async () => {
    const { tripId, step, version } = await tripWithStep();
    await upload(tripId, step.id, version, WEBP);
    const del = await call(ALICE, 'DELETE', `/api/trips/${tripId}/steps/${step.id}`, undefined, {
      'if-match': String(version + 1),
    });
    expect(del.status).toBe(200);
    expect(await storedPhotos(tripId)).toEqual([]);

    const again = await tripWithStep();
    await upload(again.tripId, again.step.id, again.version, WEBP);
    expect((await call(ALICE, 'DELETE', `/api/trips/${again.tripId}`)).status).toBe(204);
    expect(await storedPhotos(again.tripId)).toEqual([]);
  });
});
