import type {
  LayerSpecification,
  RasterSourceSpecification,
  StyleSpecification,
  TransformStyleFunction,
} from 'maplibre-gl';

/** Fond de carte vectoriel OpenFreeMap (sans clé ; service fourni sans garantie). */
export const PLAN_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/** Fond topographique OpenTopoMap (tuiles raster), utile pour les randonnées. */
export const TOPO_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    topo: {
      type: 'raster',
      tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`),
      tileSize: 256,
      maxzoom: 17,
      attribution:
        'Carte : © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA) · Données : © <a href="https://www.openstreetmap.org/copyright">contributeurs OpenStreetMap</a>',
    },
  },
  layers: [{ id: 'topo', type: 'raster', source: 'topo' }],
};

/** Plan OSM France (tuiles raster du style « osmfr » d'OpenStreetMap France), libellés en français. */
export const OSMFR_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osmfr: {
      type: 'raster',
      tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png`),
      tileSize: 256,
      maxzoom: 20,
      attribution:
        'Carte : © <a href="https://www.openstreetmap.fr" target="_blank" rel="noopener">OSM France</a> · Données : © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">contributeurs OpenStreetMap</a>',
    },
  },
  layers: [{ id: 'osmfr', type: 'raster', source: 'osmfr' }],
};

/** Imagerie satellite Esri World Imagery (tuiles raster sans clé, attribution obligatoire). */
const SATELLITE_SOURCE: RasterSourceSpecification = {
  type: 'raster',
  tiles: [
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  ],
  tileSize: 256,
  maxzoom: 19,
  attribution:
    'Imagerie : © <a href="https://www.esri.com">Esri</a>, Maxar, Earthstar Geographics et la communauté des utilisateurs SIG',
};

/**
 * Calque des sentiers de randonnée balisés (Waymarked Trails, tuiles transparentes) : se pose
 * sur n'importe quel fond, sous les zones, tracés et lieux de l'appli.
 */
export const HIKING_SOURCE: RasterSourceSpecification & { tiles: string[] } = {
  type: 'raster',
  tiles: ['https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png'],
  tileSize: 256,
  maxzoom: 18,
  attribution:
    'Sentiers : © <a href="https://hiking.waymarkedtrails.org" target="_blank" rel="noopener">waymarkedtrails.org</a> (CC-BY-SA) · Données : © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">contributeurs OpenStreetMap</a>',
};

export const HIKING_LAYER = {
  id: 'hiking',
  type: 'raster',
  source: 'hiking',
  paint: { 'raster-opacity': 0.9 },
} as const satisfies LayerSpecification;

/**
 * Couche avant laquelle insérer un calque : la première dont la source appartient à l'appli
 * (zones, tracés, lieux), pour que le calque reste dessous ; aucune (tout en haut) sinon.
 */
export function overlayBeforeId(
  layers: readonly { id: string; source?: unknown }[],
  appSources: readonly string[],
): string | undefined {
  return layers.find((l) => typeof l.source === 'string' && appSources.includes(l.source))?.id;
}

export type MapStyleId = 'plan' | 'osmfr' | 'cyclosm' | 'topo' | 'ign' | 'ignphoto' | 'satellite';

/** Style d'une seule source raster. */
function rasterStyle(id: string, source: RasterSourceSpecification): StyleSpecification {
  return { version: 8, sources: { [id]: source }, layers: [{ id, type: 'raster', source: id }] };
}

const IGN_ATTRIBUTION =
  '© <a href="https://www.ign.fr" target="_blank" rel="noopener">IGN</a> – Géoplateforme (Licence Ouverte)';

/** Tuile WMTS de la Géoplateforme IGN (accès sans clé), grille Web Mercator « PM ». */
const ignTile = (layer: string, format: string) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&FORMAT=${format}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;

/** Plan IGN (France), tuiles raster. */
export const IGN_STYLE = rasterStyle('ign', {
  type: 'raster',
  tiles: [ignTile('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png')],
  tileSize: 256,
  maxzoom: 19,
  attribution: `Plan : ${IGN_ATTRIBUTION}`,
});

/** Photographies aériennes IGN (France). */
export const IGN_PHOTO_STYLE = rasterStyle('ignphoto', {
  type: 'raster',
  tiles: [ignTile('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg')],
  tileSize: 256,
  maxzoom: 19,
  attribution: `Photographies : ${IGN_ATTRIBUTION}`,
});

/** CyclOSM (OpenStreetMap France) : pistes et itinéraires cyclables. */
export const CYCLOSM_STYLE = rasterStyle('cyclosm', {
  type: 'raster',
  tiles: ['a', 'b', 'c'].map(
    (s) => `https://${s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png`,
  ),
  tileSize: 256,
  maxzoom: 20,
  attribution:
    'Carte : <a href="https://www.cyclosm.org" target="_blank" rel="noopener">CyclOSM</a> (OSM France) · Données : © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">contributeurs OpenStreetMap</a>',
});

/** Le satellite part du style Liberty (libellés et routes), transformé par `transformFor`. */
export function styleFor(id: MapStyleId): string | StyleSpecification {
  if (id === 'topo') return TOPO_STYLE;
  if (id === 'osmfr') return OSMFR_STYLE;
  if (id === 'cyclosm') return CYCLOSM_STYLE;
  if (id === 'ign') return IGN_STYLE;
  if (id === 'ignphoto') return IGN_PHOTO_STYLE;
  return PLAN_STYLE_URL;
}

/**
 * Calques superposables, gratuits et sans clé (choix multiple, sur n'importe quel fond) : posés
 * sous les couches de l'appli (`overlayBeforeId`).
 */
export const OVERLAY_IDS = [
  'hiking',
  'cycling',
  'mtb',
  'slopes',
  'fires',
  'fireDanger',
  'radar',
] as const;
export type OverlayId = (typeof OVERLAY_IDS)[number];

export const OVERLAY_LABELS: Record<OverlayId, string> = {
  hiking: 'Sentiers de randonnée',
  cycling: 'Véloroutes',
  mtb: 'VTT',
  slopes: 'Pistes de ski',
  fires: 'Feux actifs (satellite)',
  fireDanger: 'Danger d’incendie (Europe)',
  radar: 'Radar de pluie',
};

export const OVERLAY_GROUPS: { label: string; ids: OverlayId[] }[] = [
  { label: 'Activités', ids: ['hiking', 'cycling', 'mtb', 'slopes'] },
  { label: 'Feux de forêt', ids: ['fires', 'fireDanger'] },
  { label: 'Météo', ids: ['radar'] },
];

/** Image radar RainViewer (la plus récente), lue dans weather-maps.json. */
export interface RadarFrame {
  host: string;
  path: string;
}

const waymarked = (theme: string): RasterSourceSpecification & { tiles: string[] } => ({
  ...HIKING_SOURCE,
  tiles: [`https://tile.waymarkedtrails.org/${theme}/{z}/{x}/{y}.png`],
  attribution: HIKING_SOURCE.attribution!.replace(
    'https://hiking.waymarkedtrails.org',
    `https://${theme}.waymarkedtrails.org`,
  ),
});

/** Date UTC « AAAA-MM-JJ », décalée de `days` jours. */
const utcDate = (now: Date, days = 0) =>
  new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** Requête WMS d'une tuile (MapLibre remplace {bbox-epsg-3857}). */
function wmsTile(base: string, layer: string, time: string, version: '1.1.1' | '1.3.0') {
  const crs = version === '1.3.0' ? 'CRS' : 'SRS';
  return (
    `${base}?SERVICE=WMS&REQUEST=GetMap&VERSION=${version}&LAYERS=${layer}&STYLES=` +
    `&FORMAT=image/png&TRANSPARENT=true&${crs}=EPSG:3857&WIDTH=256&HEIGHT=256` +
    `&BBOX={bbox-epsg-3857}&TIME=${time}`
  );
}

/**
 * Source d'un calque. Feux : image de la veille (journée complète) ; danger d'incendie :
 * prévision du jour ; radar : null tant que l'image RainViewer n'est pas connue.
 */
export function overlaySource(
  id: OverlayId,
  context: { now: Date; radar?: RadarFrame | null },
): (RasterSourceSpecification & { tiles: string[] }) | null {
  switch (id) {
    case 'hiking':
      return { ...HIKING_SOURCE, tiles: [...HIKING_SOURCE.tiles] };
    case 'cycling':
    case 'mtb':
    case 'slopes':
      return waymarked(id);
    case 'fires':
      return {
        type: 'raster',
        tiles: [
          wmsTile(
            'https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi',
            'VIIRS_NOAA20_Thermal_Anomalies_375m_All',
            utcDate(context.now, -1),
            '1.3.0',
          ),
        ],
        tileSize: 256,
        attribution:
          'Feux : <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a> (VIIRS)',
      };
    case 'fireDanger':
      return {
        type: 'raster',
        tiles: [
          wmsTile(
            'https://maps.effis.emergency.copernicus.eu/effis',
            'mf010.fwi',
            utcDate(context.now),
            '1.1.1',
          ),
        ],
        tileSize: 256,
        attribution:
          'Danger d’incendie : <a href="https://forest-fire.emergency.copernicus.eu" target="_blank" rel="noopener">EFFIS</a> (Copernicus)',
      };
    case 'radar':
      if (!context.radar) return null;
      return {
        type: 'raster',
        tiles: [`${context.radar.host}${context.radar.path}/256/{z}/{x}/{y}/2/1_1.png`],
        tileSize: 256,
        // Offre gratuite limitée au zoom 7 : MapLibre agrandit au-delà.
        maxzoom: 7,
        attribution:
          'Radar : <a href="https://www.rainviewer.com" target="_blank" rel="noopener">RainViewer</a>',
      };
  }
}

/** Couche raster d'un calque (identifiant et source « overlay-<id> »). */
export function overlayLayer(id: OverlayId) {
  return {
    id: `overlay-${id}`,
    type: 'raster',
    source: `overlay-${id}`,
    paint: { 'raster-opacity': id === 'fireDanger' || id === 'radar' ? 0.6 : 0.9 },
  } as const satisfies LayerSpecification;
}

/** Image radar la plus récente (null si le service ne répond pas comme prévu). */
export async function fetchRadarFrame(fetcher: typeof fetch = fetch): Promise<RadarFrame | null> {
  try {
    const res = await fetcher('https://api.rainviewer.com/public/weather-maps.json');
    if (!res.ok) return null;
    const body = (await res.json()) as { host?: unknown; radar?: { past?: { path?: unknown }[] } };
    const last = body.radar?.past?.at(-1)?.path;
    if (typeof body.host !== 'string' || typeof last !== 'string') return null;
    // L'hôte vient de la réponse : seulement un hôte HTTPS de RainViewer, et un chemin simple.
    const host = new URL(body.host);
    const trusted =
      host.protocol === 'https:' &&
      (host.hostname === 'rainviewer.com' || host.hostname.endsWith('.rainviewer.com'));
    if (!trusted || !/^\/[\w/-]+$/.test(last)) return null;
    return { host: host.origin, path: last };
  } catch {
    return null;
  }
}

/** Transformation de style à passer à la carte (création et chaque `setStyle`). */
export function transformFor(id: MapStyleId): TransformStyleFunction {
  return id === 'satellite'
    ? (previous, next) => toHybrid(guardMissingNumbers(previous, next))
    : guardMissingNumbers;
}

/** Couches du plan gardées par-dessus l'image : routes (sans contours ni tunnels) et frontières. */
function keepOnSatellite(layer: LayerSpecification): boolean {
  if (layer.type === 'symbol') return true;
  if (layer.type !== 'line') return false;
  const sourceLayer = layer['source-layer'];
  if (sourceLayer === 'boundary') return true;
  return (
    sourceLayer === 'transportation' &&
    !layer.id.startsWith('tunnel_') &&
    !layer.id.includes('casing') &&
    !layer.id.includes('hatching')
  );
}

/** Libellés lisibles sur une photo : texte clair sur halo sombre (pas les panneaux de route). */
function adaptToSatellite(layer: LayerSpecification): LayerSpecification {
  if (layer.type === 'line') {
    return { ...layer, paint: { ...layer.paint, 'line-opacity': 0.6 } };
  }
  if (layer.type === 'symbol' && !layer.id.includes('shield')) {
    return {
      ...layer,
      paint: {
        ...layer.paint,
        'text-color': '#ffffff',
        'text-halo-color': 'rgba(0, 0, 0, 0.75)',
      },
    };
  }
  return layer;
}

/**
 * Vue hybride à partir du style Liberty : imagerie Esri en dessous, puis les routes, frontières
 * et libellés du plan (aplats, bâtiments et relief retirés). Sprite et polices sont conservés ;
 * les sources qui ne servent plus sont retirées.
 */
export function toHybrid(style: StyleSpecification): StyleSpecification {
  const layers = style.layers.filter(keepOnSatellite).map(adaptToSatellite);
  const used = new Set(layers.map((layer) => ('source' in layer ? layer.source : undefined)));
  const sources = Object.fromEntries(Object.entries(style.sources).filter(([id]) => used.has(id)));
  return {
    ...style,
    sources: { satellite: { ...SATELLITE_SOURCE }, ...sources },
    layers: [{ id: 'satellite', type: 'raster', source: 'satellite' }, ...layers],
  };
}

const NUMERIC_COMPARISONS = new Set(['<', '<=', '>', '>=']);

/** `["get", "propriété"]` : nom de la propriété lue, sinon null. */
function readProperty(value: unknown): string | null {
  return Array.isArray(value) &&
    value.length === 2 &&
    value[0] === 'get' &&
    typeof value[1] === 'string'
    ? value[1]
    : null;
}

/**
 * Protège les comparaisons numériques situées à la racine du filtre ou dans des `all` imbriqués :
 * là seulement, un `false` local rend tout le filtre faux, comme l'erreur qu'il remplace. Sous `!`
 * ou `any`, le résultat changerait : on n'y touche pas.
 */
function guardExpression(expression: unknown): unknown {
  if (!Array.isArray(expression)) return expression;
  const [op, left, right] = expression;
  if (op === 'all') return [op, ...expression.slice(1).map(guardExpression)];
  if (expression.length === 3 && typeof op === 'string' && NUMERIC_COMPARISONS.has(op)) {
    const property =
      typeof right === 'number'
        ? readProperty(left)
        : typeof left === 'number'
          ? readProperty(right)
          : null;
    if (property) return ['all', ['has', property], expression];
  }
  return expression;
}

/**
 * Transformation de style (`transformStyle` de MapLibre). Le style Liberty d'OpenFreeMap compare
 * des propriétés souvent absentes à un nombre (`["<=", ["get", "ref_length"], 6]` des panneaux de
 * route) : MapLibre évalue alors `null`, consigne un avertissement par tuile et retombe sur
 * `false` pour tout le filtre. On ajoute `["has", …]` devant la comparaison (`all` s'arrête au
 * premier faux) : même résultat, sans avertissement.
 */
export function guardMissingNumbers(
  _previous: StyleSpecification | undefined,
  next: StyleSpecification,
): StyleSpecification {
  return {
    ...next,
    layers: next.layers.map((layer) =>
      'filter' in layer && layer.filter
        ? ({ ...layer, filter: guardExpression(layer.filter) } as typeof layer)
        : layer,
    ),
  };
}

/** Image transparente de 1 × 1 px. */
const BLANK_IMAGE = { width: 1, height: 1, data: new Uint8Array(4) };

/**
 * Résolveur d'images manquantes (`setMissingStyleImageResolver`). Le sprite d'OpenFreeMap n'a pas
 * d'icône pour certaines classes de lieux (`sports_centre`, `gate`…) : on enregistre une image
 * transparente, comme MapLibre le ferait sans icône, mais sans avertissement dans la console.
 */
export function missingImageResolver(map: {
  hasImage(id: string): boolean;
  addImage(id: string, image: typeof BLANK_IMAGE): unknown;
}) {
  return (id: string) => {
    if (!map.hasImage(id)) map.addImage(id, BLANK_IMAGE);
  };
}
