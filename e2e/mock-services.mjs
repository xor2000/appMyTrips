// Services externes factices pour les e2e (Photon, Overpass, OSRM, Transitous, Wikipédia,
// Wikidata et son point d'accès SPARQL) :
// réponses déterministes, sans dépendre des services réels. Ils sont appelés par le Worker, pas
// par le navigateur.
import { createServer } from 'node:http';
import { PLACES, placeAt } from './mock-places.mjs';

const PORT = Number(process.env.MOCK_SERVICES_PORT ?? 8798);

const norm = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function feature(p, i) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
    properties: {
      osm_type: 'N',
      osm_id: 1000 + i,
      osm_key: p.key,
      osm_value: p.value,
      name: p.name,
      city: p.city,
      country: 'France',
    },
  };
}

// Lieux Overpass, autour du Louvre. Le Louvre a la même référence OSM (N1000) que dans Photon :
// ajouté par la recherche, il apparaît « déjà ajouté » dans la découverte.
const OVERPASS_ELEMENTS = [
  {
    type: 'node',
    id: 1000,
    lat: 48.8606,
    lon: 2.3376,
    tags: { name: 'Musée du Louvre', tourism: 'museum', wikidata: 'Q19675' },
  },
  {
    type: 'node',
    id: 2001,
    lat: 48.863,
    lon: 2.333,
    tags: {
      name: 'Musée des Arts décoratifs',
      tourism: 'museum',
      opening_hours: 'Tu-Su 11:00-18:00',
      website: 'https://madparis.fr',
      'addr:housenumber': '107',
      'addr:street': 'Rue de Rivoli',
      'addr:city': 'Paris',
    },
  },
  {
    type: 'way',
    id: 2002,
    center: { lat: 48.8638, lon: 2.3226 },
    tags: { name: 'Musée de l’Orangerie', tourism: 'museum' },
  },
  {
    type: 'node',
    id: 2003,
    lat: 48.8622,
    lon: 2.3405,
    tags: { name: 'Café Kitsuné', amenity: 'cafe' },
  },
];

// Wikidata : le Louvre (entité, faits et libellés) ; toute autre entité est inconnue.
const claim = (property, value, type = 'wikibase-entityid') => ({
  mainsnak: { snaktype: 'value', property, datavalue: { type, value } },
});
const LOUVRE_ENTITY = {
  id: 'Q19675',
  sitelinks: { frwiki: { title: 'Musée du Louvre' } },
  descriptions: { fr: { value: 'musée d’art à Paris' } },
  claims: {
    P18: [claim('P18', 'Louvre Pyramide.jpg', 'string')],
    P373: [claim('P373', 'Louvre Museum', 'string')],
    P856: [claim('P856', 'https://www.louvre.fr', 'string')],
    P131: [claim('P131', { id: 'Q90' })],
    P571: [claim('P571', { time: '+1793-08-10T00:00:00Z' }, 'time')],
    P84: [claim('P84', { id: 'Q46868' })],
    P1435: [claim('P1435', { id: 'Q10387684' })],
    P625: [claim('P625', { latitude: 48.8606, longitude: 2.3376 }, 'globecoordinate')],
  },
};
const LABELS = {
  Q46868: 'Ieoh Ming Pei',
  Q10387684: 'monument historique classé',
  Q90: 'Paris',
};
// Guides Wikivoyage des entités (libellés et liens demandés ensemble).
const GUIDES = { Q90: { frwikivoyage: { title: 'Paris' } } };

function wikidataApi(params) {
  // Entités autour d'un point : le Louvre, partout (rapprochement d'un nom étranger).
  if (params.get('list') === 'geosearch') {
    return { query: { geosearch: [{ title: 'Q19675', dist: 15 }] } };
  }
  // Libellés et alias, toutes langues, des entités proches.
  if (params.get('props') === 'labels|aliases') {
    const ids = (params.get('ids') ?? '').split('|');
    return {
      entities: ids.includes('Q19675')
        ? {
            Q19675: {
              id: 'Q19675',
              labels: { es: { value: 'Museo del Louvre' }, fr: { value: 'musée du Louvre' } },
              aliases: { es: [{ value: 'Pirámides del Louvre' }] },
            },
          }
        : {},
    };
  }
  if (params.get('props')?.startsWith('labels')) {
    const ids = (params.get('ids') ?? '').split('|');
    return {
      entities: Object.fromEntries(
        ids.map((id) => [
          id,
          {
            labels: LABELS[id] ? { fr: { value: LABELS[id] } } : {},
            sitelinks: GUIDES[id] ?? {},
          },
        ]),
      ),
    };
  }
  const louvre =
    params.get('ids') === 'Q19675' ||
    (params.get('sites') === 'frwiki' && params.get('titles') === 'Musée du Louvre');
  return { entities: louvre ? { Q19675: LOUVRE_ENTITY } : { '-1': { missing: '' } } };
}

// Wikipédia : résumé du Louvre, et articles autour d'un point.
const SUMMARIES = {
  Musée_du_Louvre: {
    title: 'Musée du Louvre',
    extract: 'Le musée du Louvre est le plus grand musée d’art du monde.',
    content_urls: { desktop: { page: 'https://fr.wikipedia.org/wiki/Mus%C3%A9e_du_Louvre' } },
  },
};
const LOUVRE_EXTRACT = [
  'Le musée du Louvre est le plus grand musée d’art du monde.',
  '',
  '== Histoire ==',
  'Le palais du Louvre devient un musée en 1793.',
  '',
  '== Collections ==',
  'Peintures et sculptures.',
].join('\n');
const GEOSEARCH = {
  query: {
    geosearch: [
      { title: 'Musée du Louvre', dist: 12 },
      { title: 'Jardin des Tuileries', dist: 420 },
    ],
  },
};

// SPARQL : incontournables (la portée Région ajoute Versailles).
const binding = (id, name, lat, lng, sitelinks, type, unesco = false) => ({
  item: { type: 'uri', value: `http://www.wikidata.org/entity/${id}` },
  itemLabel: { type: 'literal', value: name },
  coord: { type: 'literal', value: `Point(${lng} ${lat})` },
  sitelinks: { type: 'literal', value: String(sitelinks) },
  type: { type: 'uri', value: `http://www.wikidata.org/entity/${type}` },
  ...(unesco ? { unesco: { type: 'literal', value: 'true' } } : {}),
});
function sparql(query) {
  const bindings = [
    binding('Q19675', 'Musée du Louvre', 48.8606, 2.3376, 200, 'Q33506'),
    binding('Q243', 'Tour Eiffel', 48.8584, 2.2945, 180, 'Q570116'),
    binding('Q2981', 'Cathédrale Notre-Dame de Paris', 48.853, 2.3499, 150, 'Q2977', true),
  ];
  if (query.includes('wikibase:radius "80"')) {
    bindings.push(binding('Q2946', 'Château de Versailles', 48.8049, 2.1204, 160, 'Q16560', true));
  }
  return { head: { vars: [] }, results: { bindings } };
}

// Tags OSM d'un élément demandé par sa référence (fiche « Informations ») : ceux de la découverte,
// plus des informations pratiques pour le Louvre.
const PRACTICAL_TAGS = {
  1000: { phone: '+33 1 40 20 50 50', fee: 'yes', charge: '22 EUR', wheelchair: 'yes' },
};

/** Images Wikimedia Commons du Louvre (servies par ce même service). */
function commonsImage(name) {
  return {
    title: `File:${name}`,
    imageinfo: [
      {
        mime: 'image/png',
        width: 1,
        url: `http://localhost:${PORT}/img/${encodeURIComponent(name)}`,
        thumburl: `http://localhost:${PORT}/img/${encodeURIComponent(name)}`,
        descriptionurl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name)}`,
        extmetadata: {
          Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Anne">Anne</a>' },
          LicenseShortName: { value: 'CC BY-SA 4.0' },
        },
      },
    ],
  };
}
function commons(params) {
  const pages =
    params.get('generator') === 'categorymembers'
      ? params.get('gcmtitle') === 'Category:Louvre Museum'
        ? [commonsImage('Louvre Pyramide.jpg'), commonsImage('Cour Napoléon.jpg')]
        : []
      : params.get('titles') === 'File:Louvre Pyramide.jpg'
        ? [commonsImage('Louvre Pyramide.jpg')]
        : [];
  return { query: { pages: Object.fromEntries(pages.map((p, i) => [String(i + 1), p])) } };
}
// Image PNG d'un pixel.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** Réponse Overpass : éléments dont les tags correspondent à l'une des règles de la requête. */
function overpass(query) {
  const byId = /^\[out:json\]\[timeout:\d+\];(node|way|relation)\((\d+)\);out tags;$/.exec(query);
  if (byId) {
    const el = OVERPASS_ELEMENTS.find((e) => e.type === byId[1] && e.id === Number(byId[2]));
    return {
      elements: el ? [{ ...el, tags: { ...el.tags, ...PRACTICAL_TAGS[el.id] } }] : [],
    };
  }
  const rules = [...query.matchAll(/nwr\["([^"]+)"~"\^\(([^)]+)\)\$"\]/g)].map((m) => ({
    key: m[1],
    values: m[2].split('|'),
  }));
  const elements = OVERPASS_ELEMENTS.filter((el) =>
    rules.some((r) => r.values.includes(el.tags[r.key])),
  );
  return { elements };
}

function readBody(req) {
  return new Promise((done) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => done(body));
  });
}

/** Polyligne encodée (algorithme de Google, précision 5) de points [lat, lng]. */
function encodePolyline(points) {
  let out = '';
  let prevLat = 0;
  let prevLng = 0;
  const encode = (value) => {
    let v = value < 0 ? ~(value << 1) : value << 1;
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    out += String.fromCharCode(v + 63);
  };
  for (const [lat, lng] of points) {
    const la = Math.round(lat * 1e5);
    const ln = Math.round(lng * 1e5);
    encode(la - prevLat);
    encode(ln - prevLng);
    prevLat = la;
    prevLng = ln;
  }
  return out;
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  res.setHeader('content-type', 'application/json');
  if (url.pathname === '/health') return res.end('{"ok":true}');
  // OSRM (routing.openstreetmap.de) : itinéraire fixe de 12,3 km en 25 min, tracé en trois points
  // (polyligne).
  const osrm = /^\/osrm\/routed-(car|bike|foot)\/route\/v1\/driving\/([^/]+)$/.exec(url.pathname);
  if (osrm && req.method === 'GET') {
    const [[lng1, lat1], [lng2, lat2]] = osrm[2].split(';').map((p) => p.split(',').map(Number));
    return res.end(
      JSON.stringify({
        code: 'Ok',
        routes: [
          {
            distance: 12_345,
            duration: 1_500,
            // `geometries=polyline` : polyligne de précision 5, comme le vrai service.
            geometry: encodePolyline([
              [lat1, lng1],
              [(lat1 + lat2) / 2 + 0.002, (lng1 + lng2) / 2],
              [lat2, lng2],
            ]),
          },
        ],
        waypoints: [],
      }),
    );
  }
  // Transitous : aucun itinéraire (la saisie manuelle prend le relais).
  if (url.pathname === '/transitous/api/v5/plan') {
    return res.end(JSON.stringify({ itineraries: [], direct: [] }));
  }
  if (url.pathname === '/commons/w/api.php')
    return res.end(JSON.stringify(commons(url.searchParams)));
  if (url.pathname.startsWith('/img/')) {
    res.setHeader('content-type', 'image/png');
    return res.end(PIXEL);
  }
  if (url.pathname === '/wikidata/w/api.php') {
    return res.end(JSON.stringify(wikidataApi(url.searchParams)));
  }
  if (url.pathname === '/sparql') {
    return res.end(JSON.stringify(sparql(url.searchParams.get('query') ?? '')));
  }
  const summary = /^\/wikipedia\/fr\/api\/rest_v1\/page\/summary\/(.+)$/.exec(url.pathname);
  if (summary) {
    const found = SUMMARIES[decodeURIComponent(summary[1])];
    if (found) return res.end(JSON.stringify(found));
    res.statusCode = 404;
    return res.end('{}');
  }
  if (url.pathname === '/wikipedia/fr/w/api.php') {
    // Texte de l'article (section « Histoire ») : seul le Louvre en a un.
    if (url.searchParams.get('prop') === 'extracts') {
      const title = url.searchParams.get('titles');
      const extract = title === 'Musée du Louvre' ? LOUVRE_EXTRACT : '';
      return res.end(JSON.stringify({ query: { pages: { 1: { title, extract } } } }));
    }
    return res.end(JSON.stringify(GEOSEARCH));
  }
  if (url.pathname === '/overpass/api/interpreter') {
    const query = new URLSearchParams(await readBody(req)).get('data') ?? '';
    return res.end(JSON.stringify(overpass(query)));
  }
  if (url.pathname === '/api/' || url.pathname === '/api') {
    const q = norm(url.searchParams.get('q') ?? '');
    const found = PLACES.map((p, i) => [p, i]).filter(([p]) => norm(p.name).includes(q));
    return res.end(
      JSON.stringify({ type: 'FeatureCollection', features: found.map(([p, i]) => feature(p, i)) }),
    );
  }
  if (url.pathname === '/reverse') {
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lon'));
    // Coordonnées d'un lieu connu : ce lieu (les e2e ajoutent ainsi un lieu par ses coordonnées).
    const known = placeAt(lat, lng);
    if (known) {
      return res.end(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [feature(known, PLACES.indexOf(known))],
        }),
      );
    }
    const p = { name: 'Lieu sur la carte', key: 'place', value: 'square', lat, lng, city: 'Paris' };
    return res.end(JSON.stringify({ type: 'FeatureCollection', features: [feature(p, 99)] }));
  }
  res.statusCode = 404;
  res.end('{}');
}).listen(PORT, () => console.log(`Services factices sur http://localhost:${PORT}`));
