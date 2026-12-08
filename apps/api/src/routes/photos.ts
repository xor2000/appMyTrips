import type { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getStep } from '../db/steps';
import { getSnapshot } from '../db/trips';
import {
  access,
  now,
  requireVersion,
  versionConflict,
  writeWithVersion,
  type TripsEnv,
} from './shared';

/**
 * Photo d'un lieu, rangée dans la base (table `step_photos`, à part de `steps` : l'instantané du
 * voyage ne charge jamais les images). Le navigateur la réduit avant l'envoi (1280 px, WebP) :
 * le Worker ne fait que vérifier le type et la signature du fichier, puis l'enregistre et la sert.
 * R2 a été écarté : il exige une carte bancaire, même pour son offre gratuite.
 */

/** Taille maximale reçue : D1 refuse une valeur liée de plus de 2 Mo ; une photo réduite pèse
 * quelques centaines de Ko. */
export const PHOTO_MAX_BYTES = 1024 * 1024;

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
      const bytes = await c.req.arrayBuffer();
      if (bytes.byteLength === 0 || !matches(new Uint8Array(bytes))) {
        return c.json({ error: 'invalid_image' }, 400);
      }

      // Image et identifiant dans la même transaction que la version : jamais d'image orpheline.
      const photoId = crypto.randomUUID();
      const ok = await writeWithVersion(db, id, expected, null, (guard, g) => [
        db.prepare(`DELETE FROM step_photos WHERE step_id = ? AND ${guard}`).bind(step.id, ...g),
        db
          .prepare(
            `INSERT INTO step_photos (step_id, trip_id, photo_id, content_type, data, created_at)
             SELECT ?, ?, ?, ?, ?, ? WHERE ${guard}`,
          )
          .bind(step.id, id, photoId, type, bytes, now(), ...g),
        db
          .prepare(`UPDATE steps SET photo_id = ? WHERE id = ? AND ${guard}`)
          .bind(photoId, step.id, ...g),
      ]);
      if (!ok) return versionConflict(c, id);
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
      db.prepare(`DELETE FROM step_photos WHERE step_id = ? AND ${guard}`).bind(step.id, ...g),
      db.prepare(`UPDATE steps SET photo_id = NULL WHERE id = ? AND ${guard}`).bind(step.id, ...g),
    ]);
    if (!ok) return versionConflict(c, id);
    return c.json(await getSnapshot(db, id, c.get('role')));
  });

  /** Image actuelle du lieu ; l'identifiant change à chaque envoi, d'où un cache immuable. */
  trips.get('/:id/steps/:stepId/photo/:photoId', access('read'), async (c) => {
    const row = await c.env.DB.prepare(
      'SELECT content_type, data FROM step_photos WHERE step_id = ? AND trip_id = ? AND photo_id = ?',
    )
      .bind(c.req.param('stepId'), c.req.param('id'), c.req.param('photoId'))
      .first<{ content_type: string; data: ArrayBuffer | number[] }>();
    if (!row) return c.json({ error: 'not_found' }, 404);
    const body = row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data).buffer;
    return c.body(body, 200, {
      'content-type': row.content_type,
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      // Ouverte seule dans un onglet, l'image ne peut rien exécuter.
      'content-security-policy': "default-src 'none'; sandbox",
    });
  });
}
