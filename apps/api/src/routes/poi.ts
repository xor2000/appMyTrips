import {
  POI_MAX_TILES,
  POI_MIN_ZOOM,
  POI_TILE_ZOOM,
  bboxCenter,
  parseBbox,
  parsePoiCategories,
  parseTopScope,
  parseTopSparql,
  pointInBbox,
  rankPois,
  tileBbox,
  tileOf,
  tilesForBbox,
  topCacheKey,
  topSparql,
  unionBbox,
  type Poi,
  type PoiCategory,
  type Tile,
  type TopResult,
} from '@mytrips/core';
import { Hono } from 'hono';
import type { AuthEnv } from '../auth/session';
import { getCachedPois, putCachedPois } from '../db/poiCache';
import { getCachedTop, putCachedTop } from '../db/topCache';
import { WikiClient } from '../wiki/client';
import { reverseArea } from './geocode';
import { parsePoint } from './shared';
import { PoiUnavailableError, poiProviders, searchWithFallback } from '../poi/providers';

const cacheKey = (category: PoiCategory, t: Tile) => `${category}:${POI_TILE_ZOOM}:${t.x}:${t.y}`;

/** Découverte de lieux (zone visible, par catégorie). */
export function poiRoutes(fetchImpl: typeof fetch) {
  const routes = new Hono<AuthEnv>();

  routes.get('/', async (c) => {
    const bbox = parseBbox(c.req.query('bbox'));
    if (!bbox) return c.json({ error: 'invalid_bbox' }, 400);
    const zoomParam = c.req.query('zoom');
    const zoom = zoomParam ? Number(zoomParam) : NaN;
    if (!Number.isFinite(zoom)) return c.json({ error: 'invalid_zoom' }, 400);
    const categories = parsePoiCategories(c.req.query('categories'));
    if (!categories) return c.json({ error: 'invalid_categories' }, 400);
    if (zoom < POI_MIN_ZOOM) return c.json({ error: 'zoom_too_low' }, 400);
    const tiles = tilesForBbox(bbox, POI_TILE_ZOOM);
    if (tiles.length > POI_MAX_TILES) return c.json({ error: 'area_too_large' }, 400);

    const wanted = categories.flatMap((category) =>
      tiles.map((tile) => ({ category, tile, key: cacheKey(category, tile) })),
    );
    const cached = await getCachedPois(
      c.env.DB,
      wanted.map((w) => w.key),
    );
    const missing = wanted.filter((w) => !cached.has(w.key));
    const found: Poi[] = [...cached.values()].flat();
    let source: 'cache' | Poi['source'] = 'cache';

    if (missing.length > 0) {
      // Une seule requête : catégories manquantes, sur la zone qui couvre les cases manquantes.
      const missingCategories = categories.filter((cat) => missing.some((m) => m.category === cat));
      const area = unionBbox(missing.map((m) => tileBbox(m.tile.x, m.tile.y, POI_TILE_ZOOM)));
      let result: Awaited<ReturnType<typeof searchWithFallback>>;
      try {
        result = await searchWithFallback(poiProviders(c.env, fetchImpl), area, missingCategories);
      } catch (e) {
        if (e instanceof PoiUnavailableError) {
          console.error(e.message);
          return c.json({ error: 'poi_unavailable' }, 503);
        }
        throw e;
      }
      source = result.source;
      // Répartition par case ; une case manquante sans lieu est mise en cache vide.
      const byKey = new Map<string, Poi[]>(missing.map((m) => [m.key, []]));
      for (const poi of result.pois) {
        const bucket = byKey.get(cacheKey(poi.category, tileOf(poi.lat, poi.lng, POI_TILE_ZOOM)));
        if (bucket) bucket.push(poi);
      }
      await putCachedPois(
        c.env.DB,
        [...byKey].map(([key, pois]) => ({ key, pois })),
        result.source,
      );
      found.push(...[...byKey.values()].flat());
    }

    const visible = found.filter((p) => pointInBbox(p, bbox));
    return c.json({ pois: rankPois(visible, bboxCenter(bbox)), source });
  });

  /**
   * Incontournables autour du centre de la carte (`scope` : city, region, country), classés par
   * notoriété. Cache D1 de 30 jours par portée et case de carte (pays : par son nom) ; jamais appelé au déplacement de la
   * carte (seulement au choix de la pastille ou de la portée).
   */
  routes.get('/top', async (c) => {
    const scope = parseTopScope(c.req.query('scope'));
    if (!scope) return c.json({ error: 'invalid_scope' }, 400);
    const point = parsePoint(c.req.query('lat'), c.req.query('lng'));
    if (!point) return c.json({ error: 'invalid_coordinates' }, 400);
    // Noms de la zone toujours demandés (jamais en cache : propres au point) ; le pays sert aussi
    // de clé de cache pour la portée Pays.
    const area = await reverseArea(fetchImpl, c.env, point);
    const key = topCacheKey(scope, point, area.country);
    const cached = await getCachedTop(c.env.DB, key);
    if (cached) return c.json({ places: cached, area } satisfies TopResult);
    try {
      const wiki = new WikiClient(fetchImpl, c.env);
      const places = parseTopSparql(await wiki.sparql(topSparql(scope, point)));
      await putCachedTop(c.env.DB, key, places);
      return c.json({ places, area } satisfies TopResult);
    } catch {
      return c.json({ error: 'top_unavailable' }, 502);
    }
  });

  return routes;
}
