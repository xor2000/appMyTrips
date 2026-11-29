import type { StyleSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import {
  fetchRadarFrame,
  guardMissingNumbers,
  OVERLAY_GROUPS,
  OVERLAY_IDS,
  OVERLAY_LABELS,
  overlayLayer,
  overlaySource,
  HIKING_LAYER,
  HIKING_SOURCE,
  missingImageResolver,
  overlayBeforeId,
  OSMFR_STYLE,
  PLAN_STYLE_URL,
  styleFor,
  toHybrid,
  transformFor,
  TOPO_STYLE,
} from './styles';

function styleWith(...filters: unknown[]): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [
      { id: 'fond', type: 'background' },
      ...filters.map((filter, i) => ({ id: `c${i}`, type: 'line', source: 's', filter })),
    ],
  } as StyleSpecification;
}

const filterOf = (style: StyleSpecification, index: number) =>
  (style.layers[index] as { filter?: unknown }).filter;

describe('guardMissingNumbers', () => {
  it('ne compare une propriété à un nombre que si elle existe (panneaux de route de Liberty)', () => {
    const style = styleWith([
      'all',
      ['<=', ['get', 'ref_length'], 6],
      ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
    ]);
    expect(filterOf(guardMissingNumbers(undefined, style), 1)).toEqual([
      'all',
      ['all', ['has', 'ref_length'], ['<=', ['get', 'ref_length'], 6]],
      ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
    ]);
  });

  it('protège aussi un filtre de premier niveau et le nombre placé à gauche', () => {
    const style = styleWith(['>', 3, ['get', 'rank']], ['<', ['get', 'n'], 2]);
    const fixed = guardMissingNumbers(undefined, style);
    expect(filterOf(fixed, 1)).toEqual(['all', ['has', 'rank'], ['>', 3, ['get', 'rank']]]);
    expect(filterOf(fixed, 2)).toEqual(['all', ['has', 'n'], ['<', ['get', 'n'], 2]]);
  });

  it('laisse intacts les autres filtres et les anciens filtres sans expression', () => {
    const legacy = ['<=', 'ref_length', 6];
    const equality = ['==', ['get', 'class'], 'motorway'];
    const twoProps = ['<', ['get', 'a'], ['get', 'b']];
    const style = styleWith(legacy, equality, twoProps);
    const fixed = guardMissingNumbers(undefined, style);
    expect(filterOf(fixed, 1)).toEqual(legacy);
    expect(filterOf(fixed, 2)).toEqual(equality);
    expect(filterOf(fixed, 3)).toEqual(twoProps);
    expect(fixed.layers[0]).toEqual({ id: 'fond', type: 'background' });
  });

  it('ne touche pas une comparaison sous `!` ou `any`, où l’erreur rend tout le filtre faux', () => {
    const negated = ['!', ['<', ['get', 'rank'], 3]];
    const either = ['any', ['<', ['get', 'rank'], 3], ['==', ['get', 'class'], 'park']];
    const fixed = guardMissingNumbers(undefined, styleWith(negated, either));
    expect(filterOf(fixed, 1)).toEqual(negated);
    expect(filterOf(fixed, 2)).toEqual(either);
  });

  it('ne modifie pas le style reçu', () => {
    const style = styleWith(['<=', ['get', 'ref_length'], 6]);
    const before = structuredClone(style);
    guardMissingNumbers(undefined, style);
    expect(style).toEqual(before);
  });
});

describe('missingImageResolver', () => {
  function fakeMap() {
    const images = new Map<string, { width: number; height: number; data: Uint8Array }>();
    return {
      images,
      hasImage: (id: string) => images.has(id),
      addImage: (id: string, image: { width: number; height: number; data: Uint8Array }) => {
        images.set(id, image);
      },
    };
  }

  it('remplace une icône absente du sprite par une image transparente de 1 × 1 px', () => {
    const map = fakeMap();
    void missingImageResolver(map)('sports_centre');
    const image = map.images.get('sports_centre');
    expect(image?.width).toBe(1);
    expect(image?.height).toBe(1);
    expect([...(image?.data ?? [])]).toEqual([0, 0, 0, 0]);
  });

  it('n’ajoute pas deux fois la même icône', () => {
    const map = fakeMap();
    const resolve = missingImageResolver(map);
    void resolve('gate');
    const first = map.images.get('gate');
    void resolve('gate');
    expect(map.images.get('gate')).toBe(first);
    expect(map.images.size).toBe(1);
  });
});

/** Extrait du style Liberty d'OpenFreeMap : une couche de chaque famille. */
function liberty(): StyleSpecification {
  return {
    version: 8,
    sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      ne2_shaded: { type: 'raster', url: 'https://tiles.openfreemap.org/natural_earth' },
      openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    },
    layers: [
      { id: 'background', type: 'background' },
      { id: 'natural_earth', type: 'raster', source: 'ne2_shaded' },
      { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water' },
      { id: 'building', type: 'fill', source: 'openmaptiles', 'source-layer': 'building' },
      { id: 'waterway_river', type: 'line', source: 'openmaptiles', 'source-layer': 'waterway' },
      {
        id: 'road_motorway_casing',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
      },
      {
        id: 'road_motorway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
        filter: ['<=', ['get', 'ref_length'], 6],
        paint: { 'line-color': '#fc8', 'line-width': 2 },
      },
      {
        id: 'tunnel_motorway',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
      },
      {
        id: 'road_major_rail_hatching',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'transportation',
      },
      { id: 'boundary_2', type: 'line', source: 'openmaptiles', 'source-layer': 'boundary' },
      {
        id: 'label_city',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        layout: { 'text-field': '{name}' },
        paint: { 'text-color': '#333', 'text-halo-color': '#fff' },
      },
      {
        id: 'highway-shield-non-us',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        layout: { 'text-field': '{ref}', 'icon-image': 'road_2' },
      },
    ],
  } as StyleSpecification;
}

const ids = (style: StyleSpecification) => style.layers.map((layer) => layer.id);
const layer = (style: StyleSpecification, id: string) =>
  style.layers.find((l) => l.id === id) as { paint?: Record<string, unknown> } | undefined;

describe('toHybrid (fond satellite)', () => {
  it('met l’imagerie satellite d’Esri sous les routes, frontières et libellés du plan', () => {
    const hybrid = toHybrid(liberty());
    expect(ids(hybrid)).toEqual([
      'satellite',
      'road_motorway',
      'boundary_2',
      'label_city',
      'highway-shield-non-us',
    ]);
    expect(hybrid.layers[0]).toMatchObject({ type: 'raster', source: 'satellite' });
    const source = hybrid.sources.satellite as {
      type: string;
      tiles: string[];
      attribution: string;
    };
    expect(source.type).toBe('raster');
    expect(source.tiles).toEqual([
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    ]);
    expect(source.attribution).toContain('Esri');
  });

  it('garde la source vectorielle, le sprite et les polices, sans la source inutilisée', () => {
    const hybrid = toHybrid(liberty());
    expect(Object.keys(hybrid.sources).sort()).toEqual(['openmaptiles', 'satellite']);
    expect(hybrid.sprite).toBe(liberty().sprite);
    expect(hybrid.glyphs).toBe(liberty().glyphs);
  });

  it('écrit les libellés en blanc sur halo sombre, sauf le texte des panneaux de route', () => {
    const hybrid = toHybrid(liberty());
    expect(layer(hybrid, 'label_city')?.paint).toMatchObject({
      'text-color': '#ffffff',
      'text-halo-color': 'rgba(0, 0, 0, 0.75)',
    });
    expect(layer(hybrid, 'highway-shield-non-us')?.paint?.['text-color']).toBeUndefined();
  });

  it('rend les routes translucides pour laisser voir l’image', () => {
    const paint = layer(toHybrid(liberty()), 'road_motorway')?.paint;
    expect(paint).toMatchObject({ 'line-color': '#fc8', 'line-width': 2, 'line-opacity': 0.6 });
  });

  it('ne modifie pas le style reçu', () => {
    const style = liberty();
    const before = structuredClone(style);
    toHybrid(style);
    expect(style).toEqual(before);
  });
});

describe('styleFor et transformFor', () => {
  it('le satellite part du style Liberty, transformé en vue hybride protégée', () => {
    expect(styleFor('satellite')).toBe(PLAN_STYLE_URL);
    const hybrid = transformFor('satellite')(undefined, liberty());
    expect(ids(hybrid)[0]).toBe('satellite');
    expect((hybrid.layers[1] as { filter?: unknown }).filter).toEqual([
      'all',
      ['has', 'ref_length'],
      ['<=', ['get', 'ref_length'], 6],
    ]);
  });

  it('plan et topo gardent leur style, avec la seule protection des comparaisons', () => {
    expect(styleFor('plan')).toBe(PLAN_STYLE_URL);
    expect(styleFor('topo')).toBe(TOPO_STYLE);
    expect(transformFor('plan')).toBe(guardMissingNumbers);
    expect(transformFor('topo')).toBe(guardMissingNumbers);
  });

  it('Plan OSM France : tuiles raster d’OpenStreetMap France, mentions OSM et OSM France', () => {
    expect(styleFor('osmfr')).toBe(OSMFR_STYLE);
    expect(transformFor('osmfr')).toBe(guardMissingNumbers);
    const source = OSMFR_STYLE.sources.osmfr as {
      type: string;
      tiles: string[];
      maxzoom: number;
      attribution: string;
    };
    expect(source.type).toBe('raster');
    expect(source.tiles).toEqual(
      ['a', 'b', 'c'].map((s) => `https://${s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png`),
    );
    expect(source.maxzoom).toBe(20);
    expect(source.attribution).toContain('openstreetmap.org/copyright');
    expect(source.attribution).toContain('OSM France');
    expect(OSMFR_STYLE.layers).toEqual([{ id: 'osmfr', type: 'raster', source: 'osmfr' }]);
  });
});

describe('sentiers de randonnée', () => {
  it('tuiles transparentes de Waymarked Trails, attribution obligatoire', () => {
    expect(HIKING_SOURCE.type).toBe('raster');
    expect(HIKING_SOURCE.tiles).toEqual([
      'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png',
    ]);
    expect(HIKING_SOURCE.maxzoom).toBe(18);
    expect(HIKING_SOURCE.attribution).toContain('waymarkedtrails.org');
    expect(HIKING_SOURCE.attribution).toContain('openstreetmap.org/copyright');
    expect(HIKING_LAYER).toMatchObject({ id: 'hiking', type: 'raster', source: 'hiking' });
  });

  it('se place sous la première couche de l’appli (zones, tracés, lieux)', () => {
    const layers = [
      { id: 'fond', source: 'openmaptiles' },
      { id: 'libelles', source: 'openmaptiles' },
      { id: 'zones-fill', source: 'zones' },
      { id: 'legs', source: 'legs' },
    ];
    expect(overlayBeforeId(layers, ['legs', 'zones'])).toBe('zones-fill');
  });

  it('sans couche de l’appli : tout en haut', () => {
    expect(overlayBeforeId([{ id: 'fond' }, { id: 'osmfr', source: 'osmfr' }], ['legs'])).toBe(
      undefined,
    );
  });
});

describe('nouveaux fonds sans clé : IGN et CyclOSM', () => {
  const tilesOf = (id: 'ign' | 'ignphoto' | 'cyclosm') => {
    const style = styleFor(id) as StyleSpecification;
    const source = Object.values(style.sources)[0] as { tiles: string[]; attribution: string };
    return source;
  };

  it('Plan IGN et photographies aériennes : WMTS de la Géoplateforme, mention IGN', () => {
    const plan = tilesOf('ign');
    expect(plan.tiles[0]).toContain('https://data.geopf.fr/wmts?');
    expect(plan.tiles[0]).toContain('LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2');
    expect(plan.tiles[0]).toContain('TILEMATRIX={z}&TILEROW={y}&TILECOL={x}');
    expect(plan.attribution).toContain('IGN');
    const photo = tilesOf('ignphoto');
    expect(photo.tiles[0]).toContain('LAYER=ORTHOIMAGERY.ORTHOPHOTOS');
    expect(photo.tiles[0]).toContain('FORMAT=image/jpeg');
  });

  it('CyclOSM : tuiles d’OpenStreetMap France, mention CyclOSM', () => {
    const cyclosm = tilesOf('cyclosm');
    expect(cyclosm.tiles[0]).toMatch(
      /^https:\/\/[abc]\.tile-cyclosm\.openstreetmap\.fr\/cyclosm\//,
    );
    expect(cyclosm.attribution).toContain('CyclOSM');
  });
});

describe('calques (superpositions)', () => {
  const now = new Date('2026-11-29T10:00:00Z');

  it('groupes et libellés : activités, feux de forêt, météo', () => {
    expect(OVERLAY_GROUPS.map((g) => g.label)).toEqual(['Activités', 'Feux de forêt', 'Météo']);
    expect(OVERLAY_GROUPS.flatMap((g) => g.ids)).toEqual([...OVERLAY_IDS]);
    expect(OVERLAY_LABELS.hiking).toBe('Sentiers de randonnée');
  });

  it('Waymarked Trails : véloroutes, VTT, pistes de ski', () => {
    expect(overlaySource('cycling', { now })!.tiles[0]).toBe(
      'https://tile.waymarkedtrails.org/cycling/{z}/{x}/{y}.png',
    );
    expect(overlaySource('mtb', { now })!.tiles[0]).toContain('/mtb/');
    expect(overlaySource('slopes', { now })!.tiles[0]).toContain('/slopes/');
    expect(overlaySource('hiking', { now })!.tiles).toEqual(HIKING_SOURCE.tiles);
  });

  it('feux actifs : WMS NASA GIBS (VIIRS), image de la veille', () => {
    const tile = overlaySource('fires', { now })!.tiles[0]!;
    expect(tile).toContain('https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?');
    expect(tile).toContain('LAYERS=VIIRS_NOAA20_Thermal_Anomalies_375m_All');
    expect(tile).toContain('BBOX={bbox-epsg-3857}');
    expect(tile).toContain('TIME=2026-11-28');
  });

  it('danger d’incendie : WMS EFFIS (indice FWI), prévision du jour', () => {
    const source = overlaySource('fireDanger', { now })!;
    expect(source.tiles[0]).toContain('https://maps.effis.emergency.copernicus.eu/effis?');
    expect(source.tiles[0]).toContain('LAYERS=mf010.fwi');
    expect(source.tiles[0]).toContain('TIME=2026-11-29');
    expect(source.attribution).toContain('EFFIS');
  });

  it('radar de pluie : seulement avec une image RainViewer connue, zoom 7 au plus', () => {
    expect(overlaySource('radar', { now })).toBeNull();
    const source = overlaySource('radar', {
      now,
      radar: { host: 'https://tilecache.rainviewer.com', path: '/v2/radar/abc' },
    })!;
    expect(source.tiles[0]).toBe(
      'https://tilecache.rainviewer.com/v2/radar/abc/256/{z}/{x}/{y}/2/1_1.png',
    );
    expect(source.maxzoom).toBe(7);
    expect(source.attribution).toContain('RainViewer');
  });

  it('couche : identifiant et source « overlay-<id> », un peu transparente', () => {
    expect(overlayLayer('fires')).toMatchObject({
      id: 'overlay-fires',
      type: 'raster',
      source: 'overlay-fires',
    });
  });

  it('dernière image du radar lue dans weather-maps.json ; null si la réponse est inutilisable', async () => {
    const ok = async () =>
      new Response(
        JSON.stringify({
          host: 'https://tilecache.rainviewer.com',
          radar: { past: [{ path: '/v2/radar/a' }, { path: '/v2/radar/b' }] },
        }),
      );
    expect(await fetchRadarFrame(ok as typeof fetch)).toEqual({
      host: 'https://tilecache.rainviewer.com',
      path: '/v2/radar/b',
    });
    const foreign = async () =>
      new Response(
        JSON.stringify({ host: 'https://evil.example', radar: { past: [{ path: '/v2/x' }] } }),
      );
    expect(await fetchRadarFrame(foreign as typeof fetch)).toBeNull();
    const plain = async () =>
      new Response(
        JSON.stringify({
          host: 'http://tilecache.rainviewer.com',
          radar: { past: [{ path: '/v2/x' }] },
        }),
      );
    expect(await fetchRadarFrame(plain as typeof fetch)).toBeNull();
    const empty = async () => new Response(JSON.stringify({ radar: { past: [] } }));
    expect(await fetchRadarFrame(empty as typeof fetch)).toBeNull();
    const down = async () => new Response('x', { status: 500 });
    expect(await fetchRadarFrame(down as typeof fetch)).toBeNull();
  });
});
