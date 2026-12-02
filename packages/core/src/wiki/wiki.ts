/**
 * Lecture des réponses de Wikidata et de Wikipédia (fonctions pures, partagées par l'API) :
 * entité d'un lieu (article, dates, architectes, styles, classements), libellés, articles proches
 * (geosearch). Toute valeur inattendue est ignorée.
 */

import { httpUrlOrNull, type WikiSummary } from '../poi/types';
import { wikivoyageOf, type PlacePhoto, type PlacePractical, type WikiGuide } from './place';

/** Article Wikipédia : langue (sous-domaine) et titre. */
export interface WikiArticle {
  lang: string;
  title: string;
}

/** Ce qui sert d'une entité Wikidata de lieu. */
export interface WikidataEntity {
  id: string;
  /** Article français, sinon anglais. */
  article: WikiArticle | null;
  coords: { lat: number; lng: number } | null;
  /** Année de création ou de construction (P571). */
  inception: string | null;
  /** Année d'ouverture ou d'inauguration (P1619). */
  opened: string | null;
  /** Architectes (P84), styles (P149) et classements (P1435) : identifiants à libeller. */
  architectIds: string[];
  styleIds: string[];
  heritageIds: string[];
  /** Description courte (« basilique à Lyon »), français sinon anglais. */
  description: string | null;
  /** Image principale (P18) : nom du fichier Commons. */
  imageFile: string | null;
  /** Site officiel (P856), http(s) seulement. */
  website: string | null;
  /** Catégorie Commons (P373). */
  commonsCategory: string | null;
  /** Entités administratives qui contiennent le lieu (P131). */
  locatedInIds: string[];
  /** Guide Wikivoyage du lieu lui-même. */
  wikivoyage: WikiGuide | null;
}

/** Faits affichés dans « À propos ». */
export interface PlaceFacts {
  inception: string | null;
  opened: string | null;
  architects: string[];
  styles: string[];
  heritage: string[];
}

/** Réponse de `GET /api/wiki/about` : ce que l'on sait d'un lieu. */
export interface PlaceAbout {
  /** Entité Wikidata retrouvée (à enregistrer sur l'étape), ou null. */
  wikidata: string | null;
  summary: WikiSummary | null;
  facts: PlaceFacts | null;
  /** Articles à moins d'un kilomètre, du plus proche au plus loin. */
  nearby: NearbyArticle[];
  /** Description courte Wikidata. */
  description: string | null;
  /** Site officiel (Wikidata, sinon OpenStreetMap). */
  website: string | null;
  /** Image principale puis images de la catégorie Commons de l'entité, avec leur crédit. */
  photos: PlacePhoto[];
  /** Tags OpenStreetMap utiles à la visite (lieu avec une référence OSM). */
  practical: PlacePractical | null;
  /** Guide Wikivoyage du lieu, sinon de la commune qui le contient. */
  guide: WikiGuide | null;
  /** Section « Histoire » de l'article (texte brut, abrégé), ou null. */
  history: string | null;
}

/** Article proche d'un point (geosearch). */
export interface NearbyArticle {
  title: string;
  distanceM: number;
  url: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Valeurs des déclarations d'une propriété (les « sans valeur » et « inconnu » sont ignorés). */
function claimValues(claims: unknown, property: string): unknown[] {
  if (!isRecord(claims)) return [];
  const list = claims[property];
  if (!Array.isArray(list)) return [];
  return list.flatMap((c) => {
    const snak = isRecord(c) ? c.mainsnak : null;
    if (!isRecord(snak) || snak.snaktype !== 'value' || !isRecord(snak.datavalue)) return [];
    return [snak.datavalue.value];
  });
}

const itemIds = (claims: unknown, property: string) =>
  claimValues(claims, property).flatMap((v) =>
    isRecord(v) && typeof v.id === 'string' && /^Q\d+$/.test(v.id) ? [v.id] : [],
  );

/** « +1872-00-00T00:00:00Z » → « 1872 » ; « -0050-… » → « 50 av. J.-C. ». */
export function wikidataYear(value: string): string | null {
  const m = /^([+-])0*(\d{1,9})-/.exec(value);
  if (!m) return null;
  return m[1] === '-' ? `${m[2]} av. J.-C.` : (m[2] as string);
}

function firstYear(claims: unknown, property: string): string | null {
  for (const v of claimValues(claims, property)) {
    if (isRecord(v) && typeof v.time === 'string') {
      const year = wikidataYear(v.time);
      if (year) return year;
    }
  }
  return null;
}

function firstString(claims: unknown, property: string): string | null {
  for (const v of claimValues(claims, property)) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

function firstUrl(claims: unknown, property: string): string | null {
  for (const v of claimValues(claims, property)) {
    const url = httpUrlOrNull(v);
    if (url) return url;
  }
  return null;
}

function localized(values: unknown): string | null {
  if (!isRecord(values)) return null;
  for (const lang of ['fr', 'en']) {
    const entry = values[lang];
    if (isRecord(entry) && typeof entry.value === 'string' && entry.value.trim()) {
      return entry.value.trim();
    }
  }
  return null;
}

function firstCoords(claims: unknown): WikidataEntity['coords'] {
  for (const v of claimValues(claims, 'P625')) {
    if (!isRecord(v)) continue;
    const { latitude: lat, longitude: lng } = v;
    if (
      typeof lat === 'number' &&
      typeof lng === 'number' &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      return { lat, lng };
    }
  }
  return null;
}

/** Première entité d'une réponse `wbgetentities` (props `sitelinks|claims|descriptions`), ou null. */
export function parseWikidataEntity(body: unknown): WikidataEntity | null {
  if (!isRecord(body) || !isRecord(body.entities)) return null;
  const [key, raw] = Object.entries(body.entities)[0] ?? [];
  // Entité supprimée ou inconnue (ex. tag `wikidata` OSM périmé).
  if (!isRecord(raw) || 'missing' in raw) return null;
  // L'identifiant est aussi la clé de l'entité (seule source dans certaines réponses).
  const id = raw.id ?? key;
  if (typeof id !== 'string' || !/^Q\d+$/.test(id)) return null;
  const sitelinks = isRecord(raw.sitelinks) ? raw.sitelinks : {};
  let article: WikiArticle | null = null;
  for (const lang of ['fr', 'en']) {
    const link = sitelinks[`${lang}wiki`];
    if (isRecord(link) && typeof link.title === 'string' && link.title.trim()) {
      article = { lang, title: link.title };
      break;
    }
  }
  const claims = raw.claims;
  return {
    id,
    article,
    coords: firstCoords(claims),
    inception: firstYear(claims, 'P571'),
    opened: firstYear(claims, 'P1619'),
    architectIds: itemIds(claims, 'P84'),
    styleIds: itemIds(claims, 'P149'),
    heritageIds: itemIds(claims, 'P1435'),
    description: localized(raw.descriptions),
    imageFile: firstString(claims, 'P18'),
    website: firstUrl(claims, 'P856'),
    commonsCategory: firstString(claims, 'P373'),
    locatedInIds: itemIds(claims, 'P131'),
    wikivoyage: wikivoyageOf(sitelinks),
  };
}

/** Libellés d'une réponse `wbgetentities` (props `labels`) : français, sinon anglais. */
export function parseWikidataLabels(body: unknown): Record<string, string> {
  const labels: Record<string, string> = {};
  if (!isRecord(body) || !isRecord(body.entities)) return labels;
  for (const [id, raw] of Object.entries(body.entities)) {
    const label = localized(isRecord(raw) ? raw.labels : null);
    if (label) labels[id] = label;
  }
  return labels;
}

const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase('fr') + s.slice(1);

/** Faits du lieu, avec les libellés connus (identifiants sans libellé ignorés). */
export function placeFacts(entity: WikidataEntity, labels: Record<string, string>): PlaceFacts {
  const named = (ids: string[]) => ids.flatMap((id) => (labels[id] ? [labels[id]] : []));
  return {
    inception: entity.inception,
    opened: entity.opened,
    architects: named(entity.architectIds),
    styles: named(entity.styleIds).map(capitalize),
    heritage: named(entity.heritageIds).map(capitalize),
  };
}

/** Lien vers un article (toujours le vrai Wikipédia, même si l'API passe par un relais). */
export function wikipediaArticleUrl(lang: string, title: string): string {
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

/** Articles d'une réponse `list=geosearch`, sans `excludeTitle` ni doublon, du plus proche au plus loin. */
export function parseGeosearch(
  body: unknown,
  lang: string,
  excludeTitle?: string,
): NearbyArticle[] {
  const list =
    isRecord(body) && isRecord(body.query) && Array.isArray(body.query.geosearch)
      ? body.query.geosearch
      : [];
  const seen = new Set<string>(excludeTitle ? [excludeTitle] : []);
  const articles: NearbyArticle[] = [];
  for (const raw of list) {
    if (!isRecord(raw) || typeof raw.title !== 'string' || typeof raw.dist !== 'number') continue;
    if (seen.has(raw.title)) continue;
    seen.add(raw.title);
    articles.push({
      title: raw.title,
      distanceM: Math.round(raw.dist),
      url: wikipediaArticleUrl(lang, raw.title),
    });
  }
  return articles.sort((a, b) => a.distanceM - b.distanceM);
}

/** Mots significatifs d'un nom : sans accents, casse ni ponctuation, mots de 3 lettres ou plus. */
function words(name: string): string[] {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
}

/**
 * Article dont le nom correspond au lieu : tous les mots significatifs du plus court des deux noms
 * se retrouvent dans l'autre, et au moins deux (un seul mot en commun désigne souvent un autre
 * lieu : « Café de Flore » n'est pas « Flore ») ; un nom d'un seul mot doit être identique. Jamais
 * « le plus proche par défaut » : null si rien ne correspond.
 */
export function findArticleByName(articles: NearbyArticle[], name: string): string | null {
  const target = words(name);
  if (target.length === 0) return null;
  return articles.find((a) => sameName(target, words(a.title)))?.title ?? null;
}

/** Règle de `findArticleByName` sur deux noms déjà découpés en mots significatifs. */
function sameName(target: string[], candidate: string[]): boolean {
  if (target.length === 0 || candidate.length === 0) return false;
  const [short, long] =
    candidate.length <= target.length ? [candidate, target] : [target, candidate];
  const same = short.length === 1 ? long.length === 1 && short[0] === long[0] : true;
  return same && short.every((w) => long.includes(w));
}

/** Libellés et alias d'une entité, dans toutes les langues, sans doublon. */
function entityNames(raw: Record<string, unknown>): Set<string> {
  const names = new Set<string>();
  const add = (v: unknown) => {
    if (isRecord(v) && typeof v.value === 'string') names.add(v.value);
  };
  if (isRecord(raw.labels)) Object.values(raw.labels).forEach(add);
  if (isRecord(raw.aliases)) {
    for (const list of Object.values(raw.aliases)) if (Array.isArray(list)) list.forEach(add);
  }
  return names;
}

/**
 * Règle plus stricte pour les libellés (toutes langues, alias) : tous les mots du nom du lieu se
 * retrouvent dans le libellé. Un libellé inclus dans un nom plus long ne suffit pas : « Hotel
 * Plaza Nueva » n'est pas la place « Plaza Nueva ».
 */
function nameInLabel(target: string[], label: string[]): boolean {
  if (target.length === 1) return label.length === 1 && label[0] === target[0];
  return target.length > 0 && target.every((w) => label.includes(w));
}

/**
 * Entité dont un libellé ou un alias, dans n'importe quelle langue, contient tous les mots du nom
 * du lieu (`nameInLabel`). `body` : réponse de `wbgetentities` (`sites=frwiki`,
 * `props=labels|aliases|sitelinks`) pour les articles `titles`, examinés dans leur ordre (le plus
 * proche d'abord). Retrouve « Plaza Nueva » derrière l'article « Place Neuve (Séville) ».
 */
export function findEntityByNames(
  body: unknown,
  titles: string[],
  name: string,
): { id: string; title: string } | null {
  const target = words(name);
  if (target.length === 0 || !isRecord(body) || !isRecord(body.entities)) return null;
  const byTitle = new Map<string, { id: string; raw: Record<string, unknown> }>();
  for (const [id, raw] of Object.entries(body.entities)) {
    if (!/^Q\d+$/.test(id) || !isRecord(raw) || !isRecord(raw.sitelinks)) continue;
    const link = raw.sitelinks.frwiki;
    if (isRecord(link) && typeof link.title === 'string') byTitle.set(link.title, { id, raw });
  }
  // Libellés découpés à la demande, du plus proche au plus loin : arrêt à la première
  // correspondance (réponse parfois volumineuse, 10 ms de CPU par requête du Worker).
  for (const title of titles) {
    const entity = byTitle.get(title);
    if (!entity) continue;
    for (const n of entityNames(entity.raw)) {
      if (nameInLabel(target, words(n))) return { id: entity.id, title };
    }
  }
  return null;
}

/** Entité Wikidata du tag `wikidata` d'un élément OpenStreetMap ; null si absent ou invalide. */
export function osmWikidataId(tags: Record<string, string> | null): string | null {
  const id = tags?.wikidata?.trim();
  return id && /^Q\d{1,12}$/.test(id) ? id : null;
}

/** Taille de la section « Histoire » affichée : au-delà, coupée en fin de phrase. */
const HISTORY_MAX = 1500;
/** Titres reconnus : « Histoire », « Historique », « History », seuls ou suivis d'un complément. */
const HISTORY_TITLE = /^(histoire|historique|history)(\s|$)/i;
/** Sujets qui ne sont pas l'histoire du lieu. */
const NOT_HISTORY = /^histoire\s+naturelle/i;

/** Titre de section `== Titre ==` (niveau = nombre de « = »), ou null. */
function heading(line: string): { level: number; title: string } | null {
  const m = /^(={2,6})\s*(.*?)\s*\1$/.exec(line.trim());
  return m?.[1] && m[2] ? { level: m[1].length, title: m[2] } : null;
}

/**
 * Coupe un texte trop long à la fin d'une phrase (« . », « ! », « ? », éventuellement suivis d'un
 * guillemet), jamais après une abréviation (mot de 3 lettres au plus ou initiale : « av. J.-C. »,
 * « St. »), ni avant la moitié de la longueur ; sinon au dernier espace. Termine par « … ».
 */
function shorten(text: string): string {
  if (text.length <= HISTORY_MAX) return text;
  const cut = text.slice(0, HISTORY_MAX - 2);
  let end = -1;
  for (const m of cut.matchAll(/([\p{L}\p{N}»”)]+)([.!?])[»”]?(?=\s)/gu)) {
    const word = m[1] ?? '';
    const abbreviation = m[2] === '.' && /^\p{L}{1,3}$/u.test(word);
    if (!abbreviation) end = (m.index ?? 0) + m[0].length;
  }
  if (end < HISTORY_MAX / 2) end = cut.lastIndexOf(' ');
  return `${cut.slice(0, end > 0 ? end : cut.length).trim()} …`;
}

/**
 * Section « Histoire » (ou « Historique », « History », « Histoire du château »…) d'un article,
 * d'après sa réponse `prop=extracts&explaintext&exsectionformat=wiki` : texte brut jusqu'au titre
 * suivant de même niveau ou supérieur, sous-titres retirés, paragraphes gardés, abrégé au-delà de
 * 1 500 caractères (`shorten`). Null sans section ou si elle est vide.
 */
export function parseHistorySection(body: unknown): string | null {
  if (!isRecord(body) || !isRecord(body.query) || !isRecord(body.query.pages)) return null;
  const page = Object.values(body.query.pages)[0];
  if (!isRecord(page) || typeof page.extract !== 'string') return null;
  const lines = page.extract.split('\n');
  let level = 0;
  const start = lines.findIndex((l) => {
    const h = heading(l);
    if (!h || !HISTORY_TITLE.test(h.title) || NOT_HISTORY.test(h.title)) return false;
    level = h.level;
    return true;
  });
  if (start < 0) return null;
  const kept: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const h = heading(line);
    if (h && h.level <= level) break;
    // Sous-titres retirés : seuls les paragraphes restent.
    if (!h) kept.push(line.trim());
  }
  const text = kept
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text ? shorten(text) : null;
}
