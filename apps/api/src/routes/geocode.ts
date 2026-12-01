import { stepTypeFromOsm, type Place, type TopResult } from '@mytrips/core';
import { Hono } from 'hono';
import type { AuthEnv } from '../auth/session';
import type { Bindings } from '../env';

const DEFAULT_PHOTON_URL = 'https://photon.komoot.io';
/** Identification demandée par la politique d'usage de Photon (sans donnée personnelle). */
const USER_AGENT = 'MyTrips/0.1 (application personnelle de carnet de voyage)';

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, string | number | undefined>;
}

function toPlace(f: PhotonFeature): Place | null {
  const [lng, lat] = f.geometry?.coordinates ?? [];
  const p = f.properties ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : undefined);
  const street = [str('housenumber'), str('street')].filter(Boolean).join(' ');
  const town = [str('postcode'), str('city') ?? str('town') ?? str('village')]
    .filter(Boolean)
    .join(' ');
  const address = [street, town, str('country')].filter(Boolean).join(', ') || null;
  const name = str('name') ?? (street || str('city') || address);
  if (!name) return null;
  const osmType = str('osm_type');
  const osmId = p.osm_id;
  return {
    name,
    address,
    lat,
    lng,
    type: stepTypeFromOsm(str('osm_key'), str('osm_value')),
    osmRef: osmType && osmId !== undefined ? `${osmType}${osmId}` : null,
  };
}

/**
 * Noms de la zone d'un point (ville, région, pays) par le géocodage inverse de Photon ; noms nuls si
 * le service échoue (ils ne servent qu'aux libellés).
 */
export async function reverseArea(
  fetchImpl: typeof fetch,
  env: Pick<Bindings, 'PHOTON_URL'>,
  point: { lat: number; lng: number },
): Promise<TopResult['area']> {
  const none = { city: null, region: null, country: null };
  try {
    const base = (env.PHOTON_URL ?? DEFAULT_PHOTON_URL).replace(/\/+$/, '');
    const params = new URLSearchParams({
      lat: String(point.lat),
      lon: String(point.lng),
      lang: 'fr',
      limit: '1',
    }).toString();
    const res = await fetchImpl(`${base}/reverse?${params}`, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      // Simples libellés : un Photon lent ne doit pas retenir la recherche.
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return none;
    const body = (await res.json()) as { features?: PhotonFeature[] };
    const p = body.features?.[0]?.properties ?? {};
    const str = (...keys: string[]) => {
      for (const k of keys) if (typeof p[k] === 'string' && p[k]) return p[k] as string;
      return null;
    };
    return { city: str('city', 'town', 'village'), region: str('state'), country: str('country') };
  } catch {
    return none;
  }
}

function parseCoord(value: string | undefined, max: number): number | null {
  if (value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : NaN;
}

/** Relais du géocodage Photon : recherche de lieux et géocodage inverse. */
export function geocodeRoutes(fetchImpl: typeof fetch) {
  const routes = new Hono<AuthEnv>();

  async function photon(
    c: { env: AuthEnv['Bindings'] },
    path: string,
    params: Record<string, string>,
  ) {
    // Concaténation : une base avec chemin (relais) est gardée.
    const base = (c.env.PHOTON_URL ?? DEFAULT_PHOTON_URL).replace(/\/+$/, '');
    const url = new URL(`${base}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await fetchImpl(url.toString(), {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`Photon ${res.status}`);
    const body = (await res.json()) as { features?: PhotonFeature[] };
    // Photon renvoie parfois plusieurs fois le même lieu : un seul par objet OSM (ou par point).
    const seen = new Set<string>();
    return (body.features ?? [])
      .map(toPlace)
      .filter((p): p is Place => p !== null)
      .filter((p) => {
        const key = p.osmRef ?? `${p.name}@${p.lat},${p.lng}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  routes.get('/', async (c) => {
    const q = (c.req.query('q') ?? '').trim();
    if (!q || q.length > 200) return c.json({ error: 'invalid_query' }, 400);
    const lat = parseCoord(c.req.query('lat'), 90);
    const lng = parseCoord(c.req.query('lng'), 180);
    const params: Record<string, string> = { q, lang: 'fr', limit: '8' };
    // Biais vers la zone visible de la carte, si elle est fournie.
    if (lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng)) {
      params.lat = String(lat);
      params.lon = String(lng);
    }
    try {
      return c.json({ results: await photon(c, '/api/', params) });
    } catch {
      return c.json({ error: 'geocoder_unavailable' }, 502);
    }
  });

  routes.get('/reverse', async (c) => {
    const lat = parseCoord(c.req.query('lat'), 90);
    const lng = parseCoord(c.req.query('lng'), 180);
    if (lat === null || lng === null || Number.isNaN(lat) || Number.isNaN(lng)) {
      return c.json({ error: 'invalid_coordinates' }, 400);
    }
    try {
      const results = await photon(c, '/reverse', {
        lat: String(lat),
        lon: String(lng),
        lang: 'fr',
        limit: '1',
      });
      return c.json({ result: results[0] ?? null });
    } catch {
      return c.json({ error: 'geocoder_unavailable' }, 502);
    }
  });

  return routes;
}
