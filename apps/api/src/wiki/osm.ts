import { osmTagsQuery, parseOsmTags } from '@mytrips/core';
import { USER_AGENT } from '../poi/providers';

/** Délai par instance Overpass pour une simple lecture de tags (6 s au plus avec deux instances). */
const TIMEOUT_MS = 3000;

/**
 * Tags OpenStreetMap d'un élément (`N123`, `W45`, `R6`), lus sur la première instance Overpass qui
 * répond. Null si la référence est invalide, l'élément introuvable ou aucune instance disponible :
 * ces informations sont un complément, jamais une cause d'échec.
 */
export async function fetchOsmTags(
  ref: string,
  urls: readonly string[],
  fetchImpl: typeof fetch,
): Promise<Record<string, string> | null> {
  const query = osmTagsQuery(ref);
  if (!query) return null;
  for (const url of urls) {
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'user-agent': USER_AGENT,
          accept: 'application/json',
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return parseOsmTags(await res.json());
    } catch {
      // Instance suivante.
    }
  }
  return null;
}
