/**
 * Incontournables d'une zone (Wikidata, requête SPARQL), classés par notoriété : nombre d'articles
 * Wikipédia du lieu (`wikibase:sitelinks`), en une seule requête. Portées : ville (10 km autour du
 * centre de la carte), région (80 km), pays (lieux classés du pays du centre).
 */
import { tileOf } from '../poi/tiles';
import type { StepType } from '../step/types';

export const TOP_SCOPES = ['city', 'region', 'country'] as const;
export type TopScope = (typeof TOP_SCOPES)[number];

/** Nombre de lieux renvoyés au plus. */
export const TOP_LIMIT = 30;

/** Lieu incontournable, au format normalisé. */
export interface TopPlace {
  /** Entité Wikidata (« Q123 »). */
  id: string;
  name: string;
  /** Description Wikidata courte (« musée à Lyon »), ou null. */
  description: string | null;
  lat: number;
  lng: number;
  /** Nombre d'articles Wikipédia (toutes langues) : la notoriété. */
  sitelinks: number;
  /** Patrimoine mondial de l'UNESCO. */
  unesco: boolean;
  stepType: StepType;
}

/** Réponse de `GET /api/poi/top`. */
export interface TopResult {
  places: TopPlace[];
  /** Noms de la zone (géocodage inverse), pour les libellés et le lien Wikivoyage. */
  area: { city: string | null; region: string | null; country: string | null };
}

const RADIUS_KM: Record<Exclude<TopScope, 'country'>, number> = { city: 10, region: 80 };
/** Notoriété minimale : écarte les lieux très peu connus (et allège la requête). */
const MIN_SITELINKS: Record<TopScope, number> = { city: 3, region: 8, country: 15 };
/** Case de carte du cache, selon la portée. */
const CACHE_ZOOM: Record<TopScope, number> = { city: 13, region: 10, country: 8 };

/** Types Wikidata retenus, avec le type d'étape correspondant. */
const TYPES: Record<string, StepType> = {
  Q33506: 'museum', // musée
  Q207694: 'museum', // musée d'art
  Q16970: 'monument', // église
  Q2977: 'monument', // cathédrale
  Q163687: 'monument', // basilique
  Q160742: 'monument', // abbaye
  Q44539: 'monument', // temple
  Q32815: 'monument', // mosquée
  Q23413: 'monument', // château fort
  Q16560: 'monument', // palais
  Q4989906: 'monument', // monument
  Q12518: 'monument', // tour
  Q12280: 'monument', // pont
  Q839954: 'monument', // site archéologique
  Q22698: 'park', // parc
  Q1107656: 'park', // jardin
  Q43501: 'attraction', // zoo
  Q174782: 'attraction', // place
  Q570116: 'attraction', // attraction touristique
};
/** Ordre de préférence quand un lieu a plusieurs types. */
const TYPE_RANK: StepType[] = ['museum', 'monument', 'park', 'attraction'];

export function parseTopScope(value: string | undefined): TopScope | null {
  return TOP_SCOPES.find((s) => s === value) ?? null;
}

/** Coordonnée arrondie au 1/10 000 (environ 10 m), sans notation exponentielle. */
const coord = (n: number) => String(Number(n.toFixed(4)) || 0);

/**
 * Clé du cache D1 : portée et case de carte du centre ; pour le pays, son nom (géocodage inverse),
 * pour ne jamais partager une entrée entre deux pays voisins (case seulement si le nom manque).
 */
export function topCacheKey(
  scope: TopScope,
  point: { lat: number; lng: number },
  country: string | null = null,
): string {
  if (scope === 'country' && country) {
    const slug = country
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    if (slug) return `country:${slug}`;
  }
  const zoom = CACHE_ZOOM[scope];
  const t = tileOf(point.lat, point.lng, zoom);
  return `${scope}:${zoom}:${t.x}:${t.y}`;
}

/** Requête SPARQL de la portée (le point vient d'une coordonnée validée, rendue en nombre). */
export function topSparql(scope: TopScope, point: { lat: number; lng: number }): string {
  const center = `"Point(${coord(point.lng)} ${coord(point.lat)})"^^geo:wktLiteral`;
  const types = Object.keys(TYPES)
    .map((id) => `wd:${id}`)
    .join(' ');
  // Une ligne par lieu : plusieurs types, classements ou branches de l'union en donneraient
  // plusieurs (et moins de lieux distincts sous la limite).
  const select = `SELECT ?item ?itemLabel ?itemDescription ?coord ?sitelinks
  (SAMPLE(?anyType) AS ?type) (MAX(?isUnesco) AS ?unesco) WHERE {`;
  const tail = `
  OPTIONAL { ?item wdt:P1435 wd:Q9259 . BIND(true AS ?isUnesco) }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en" . }
}
GROUP BY ?item ?itemLabel ?itemDescription ?coord ?sitelinks
ORDER BY DESC(?sitelinks)
LIMIT ${TOP_LIMIT * 2}`;
  if (scope === 'country') {
    return `${select}
  { SELECT ?country WHERE {
      SERVICE wikibase:around {
        ?near wdt:P625 ?nearCoord .
        bd:serviceParam wikibase:center ${center} ; wikibase:radius "10" .
      }
      ?near wdt:P17 ?country .
    } LIMIT 1 }
  ?item wdt:P17 ?country ; wdt:P1435 ?heritage ; wdt:P625 ?coord ; wikibase:sitelinks ?sitelinks .
  FILTER(?sitelinks >= ${MIN_SITELINKS.country})
  OPTIONAL { ?item wdt:P31 ?anyType . VALUES ?anyType { ${types} } }${tail}`;
  }
  return `${select}
  SERVICE wikibase:around {
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:center ${center} ; wikibase:radius "${RADIUS_KM[scope]}" .
  }
  ?item wikibase:sitelinks ?sitelinks .
  FILTER(?sitelinks >= ${MIN_SITELINKS[scope]})
  { ?item wdt:P31 ?anyType . VALUES ?anyType { ${types} } } UNION { ?item wdt:P1435 ?heritage . }${tail}`;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const value = (b: Record<string, unknown>, key: string): string | null => {
  const cell = b[key];
  return isRecord(cell) && typeof cell.value === 'string' ? cell.value : null;
};

const ENTITY = /^https?:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/;
const POINT = /^Point\((-?[\d.]+) (-?[\d.]+)\)$/;

/** Lieux d'une réponse SPARQL (JSON), sans doublon, du plus connu au moins connu. */
export function parseTopSparql(body: unknown): TopPlace[] {
  const bindings =
    isRecord(body) && isRecord(body.results) && Array.isArray(body.results.bindings)
      ? body.results.bindings
      : [];
  const places = new Map<string, TopPlace>();
  for (const b of bindings) {
    if (!isRecord(b)) continue;
    const id = ENTITY.exec(value(b, 'item') ?? '')?.[1];
    const name = value(b, 'itemLabel')?.trim();
    const point = POINT.exec(value(b, 'coord') ?? '');
    const sitelinks = Number(value(b, 'sitelinks'));
    if (!id || !name || name === id || !point || !Number.isFinite(sitelinks)) continue;
    const lng = Number(point[1]);
    const lat = Number(point[2]);
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) continue;
    const typeId = ENTITY.exec(value(b, 'type') ?? '')?.[1];
    const stepType = (typeId && TYPES[typeId]) || null;
    const unesco = value(b, 'unesco') === 'true';
    const known = places.get(id);
    if (known) {
      known.unesco ||= unesco;
      if (stepType && TYPE_RANK.indexOf(stepType) < TYPE_RANK.indexOf(known.stepType)) {
        known.stepType = stepType;
      }
      continue;
    }
    places.set(id, {
      id,
      name,
      description: value(b, 'itemDescription')?.trim() || null,
      lat,
      lng,
      sitelinks,
      unesco,
      // Lieu retenu pour son seul classement (sans type connu) : « attraction ».
      stepType: stepType ?? 'attraction',
    });
  }
  return [...places.values()].sort((a, b) => b.sitelinks - a.sitelinks).slice(0, TOP_LIMIT);
}
