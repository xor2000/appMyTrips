import type { TopPlace } from '@mytrips/core';

/** Durée de validité d'une entrée : les lieux connus changent peu. */
export const TOP_CACHE_TTL_MS = 30 * 24 * 3600 * 1000;

/** Incontournables encore valides pour cette clé (sans les noms de zone), ou null. */
export async function getCachedTop(
  db: D1Database,
  key: string,
  now = Date.now(),
): Promise<TopPlace[] | null> {
  const since = new Date(now - TOP_CACHE_TTL_MS).toISOString();
  const row = await db
    .prepare('SELECT payload FROM top_cache WHERE key = ? AND created_at > ?')
    .bind(key, since)
    .first<{ payload: string }>();
  return row ? (JSON.parse(row.payload) as TopPlace[]) : null;
}

/** Enregistre (ou remplace) une réponse complète. */
export async function putCachedTop(
  db: D1Database,
  key: string,
  places: TopPlace[],
  now = Date.now(),
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO top_cache (key, payload, created_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET payload = excluded.payload, created_at = excluded.created_at`,
    )
    .bind(key, JSON.stringify(places), new Date(now).toISOString())
    .run();
}
