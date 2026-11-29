import type { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getStep } from '../db/steps';
import { getSnapshot } from '../db/trips';
import { access, requireVersion, versionConflict, writeWithVersion, type TripsEnv } from './shared';

/**
 * Photo d'un lieu, rangée dans R2. Le navigateur la réduit avant l'envoi (WebP ~1600 px) : le
 * Worker ne fait que vérifier le type et la signature du fichier, puis le range et le sert.
 */

/** Taille maximale reçue (une photo réduite pèse quelques centaines de Ko). */
export const PHOTO_MAX_BYTES = 3 * 1024 * 1024;

/** Types acceptés et leur signature (premiers octets du fichier). */
const SIGNATURES: Record<string, (b: Uint8Array) => boolean> = {
  'image/webp': (b) =>
    b.length >= 12 &&
    String.fromCharCode(...b.subarray(0, 4)) === 'RIFF' &&
    String.fromCharCode(...b.subarray(8, 12)) === 'WEBP',
  'image/jpeg': (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) =>
    b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v),
};

export const photoKey = (tripId: string, stepId: string, photoId: string) =>
  `trips/${tripId}/steps/${stepId}/${photoId}`;

/**
 * Efface des images après une écriture déjà enregistrée : un échec de R2 ne doit pas faire
 * répondre 500 (le client réessaierait et prendrait un faux conflit). L'objet reste orphelin,
 * sans être servi (l'identifiant n'est plus en base).
 */
export async function deleteQuietly(bucket: R2Bucket, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  try {
    await bucket.delete(keys);
  } catch {
    // Orphelin sans conséquence (voir ci-dessus).
  }
}

/** Supprime toutes les images sous un préfixe (étape ou voyage), page par page. */
export async function deletePhotos(bucket: R2Bucket, prefix: string): Promise<void> {
  try {
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ prefix, cursor });
      if (page.objects.length > 0) await bucket.delete(page.objects.map((o) => o.key));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  } catch {
    // Après la suppression en base : des images orphelines ne sont plus servies.
  }
}

export function registerPhotoRoutes(trips: Hono<TripsEnv>) {
  trips.put(
    '/:id/steps/:stepId/photo',
    access('write'),
    bodyLimit({ maxSize: PHOTO_MAX_BYTES, onError: (c) => c.json({ error: 'too_large' }, 413) }),
    async (c) => {
      const id = c.req.param('id');
      const db = c.env.DB;
      const type = (c.req.header('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
      const matches = SIGNATURES[type];
      if (!matches) return c.json({ error: 'unsupported_type' }, 415);
      const expected = requireVersion(c);
      if (expected instanceof Response) return expected;
      const step = await getStep(db, id, c.req.param('stepId'));
      if (!step || step.kind !== 'step') return c.json({ error: 'not_found' }, 404);
      const bytes = new Uint8Array(await c.req.arrayBuffer());
      if (bytes.length === 0 || !matches(bytes)) return c.json({ error: 'invalid_image' }, 400);

      const photoId = crypto.randomUUID();
      const key = photoKey(id, step.id, photoId);
      await c.env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: type } });
      let ok: boolean;
      try {
        ok = await writeWithVersion(db, id, expected, null, (guard, g) => [
          db
            .prepare(`UPDATE steps SET photo_id = ? WHERE id = ? AND ${guard}`)
            .bind(photoId, step.id, ...g),
        ]);
      } catch (e) {
        await deleteQuietly(c.env.PHOTOS, [key]);
        throw e;
      }
      if (!ok) {
        // Écriture refusée : l'image envoyée ne doit pas rester orpheline.
        await deleteQuietly(c.env.PHOTOS, [key]);
        return versionConflict(c, id);
      }
      if (step.photo) await deleteQuietly(c.env.PHOTOS, [photoKey(id, step.id, step.photo)]);
      return c.json(await getSnapshot(db, id, c.get('role')));
    },
  );

  trips.delete('/:id/steps/:stepId/photo', access('write'), async (c) => {
    const id = c.req.param('id');
    const db = c.env.DB;
    const expected = requireVersion(c);
    if (expected instanceof Response) return expected;
    const step = await getStep(db, id, c.req.param('stepId'));
    if (!step?.photo) return c.json({ error: 'not_found' }, 404);
    const ok = await writeWithVersion(db, id, expected, null, (guard, g) => [
      db.prepare(`UPDATE steps SET photo_id = NULL WHERE id = ? AND ${guard}`).bind(step.id, ...g),
    ]);
    if (!ok) return versionConflict(c, id);
    await deleteQuietly(c.env.PHOTOS, [photoKey(id, step.id, step.photo)]);
    return c.json(await getSnapshot(db, id, c.get('role')));
  });

  /** Image actuelle du lieu ; l'identifiant change à chaque envoi, d'où un cache immuable. */
  trips.get('/:id/steps/:stepId/photo/:photoId', access('read'), async (c) => {
    const id = c.req.param('id');
    const step = await getStep(c.env.DB, id, c.req.param('stepId'));
    const photoId = c.req.param('photoId');
    if (!step?.photo || step.photo !== photoId) return c.json({ error: 'not_found' }, 404);
    const object = await c.env.PHOTOS.get(photoKey(id, step.id, photoId));
    if (!object) return c.json({ error: 'not_found' }, 404);
    return c.body(object.body, 200, {
      'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      // Ouverte seule dans un onglet, l'image ne peut rien exécuter.
      'content-security-policy': "default-src 'none'; sandbox",
    });
  });
}
