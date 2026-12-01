/**
 * Données complémentaires de la fiche « Informations » d'un lieu (fonctions pures, partagées par
 * l'API) : images Wikimedia Commons de l'entité, guide Wikivoyage, tags OpenStreetMap utiles à la
 * visite. Toute valeur inattendue est ignorée ; rien n'est déduit ni inventé.
 */

import { httpUrlOrNull, textOrNull } from '../poi/types';

/** Image Wikimedia Commons d'un lieu, avec son crédit. */
export interface PlacePhoto {
  /** Titre du fichier (« File:… »). */
  title: string;
  /** Vignette (largeur demandée à l'API), sinon l'image entière. */
  thumbUrl: string;
  url: string;
  /**
   * Image agrandie : vignette de 1280 px quand l'original est plus large (jamais l'original
   * volumineux), sinon l'original.
   */
  zoomUrl: string;
  /** Page du fichier sur Commons (licence complète). */
  pageUrl: string;
  /** Auteur, en texte brut. */
  author: string | null;
  license: string | null;
}

/** Guide Wikivoyage. */
export interface WikiGuide {
  title: string;
  url: string;
}

/** Informations pratiques tirées des tags OpenStreetMap du lieu. */
export interface PlacePractical {
  openingHours: string | null;
  phone: string | null;
  website: string | null;
  /** Tag `fee` : entrée gratuite ou payante. */
  fee: 'free' | 'paid' | null;
  /** Tag `charge` : tarif, tel quel (« 12 EUR »). */
  charge: string | null;
  wheelchair: 'yes' | 'limited' | 'no' | null;
  reservation: 'required' | 'recommended' | 'yes' | 'no' | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Texte d'un fragment HTML (crédits Commons) : balises retirées, entités décodées. */
export function htmlToText(html: unknown): string {
  if (typeof html !== 'string') return '';
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
      if (code[0] === '#') {
        const n =
          code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
      }
      return ENTITIES[code.toLowerCase()] ?? all;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function prefixed(prefix: string, name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === '' || trimmed.length > 250) return null;
  return trimmed.startsWith(prefix) ? trimmed : `${prefix}${trimmed}`;
}

/** Titre Commons d'un fichier (valeur de P18). */
export const commonsFileTitle = (name: string) => prefixed('File:', name);
/** Titre Commons d'une catégorie (valeur de P373). */
export const commonsCategoryTitle = (name: string) => prefixed('Category:', name);

const IMAGE_MIME = /^image\/(jpeg|png|webp|gif)$/;
/** Largeur de l'image agrandie (px). */
const ZOOM_WIDTH = 1280;
/** Longueur maximale d'un crédit (auteur, licence). */
const MAX_CREDIT = 200;

/** Images d'une réponse `query` (`prop=imageinfo`, `iiprop=url|mime|extmetadata`), triées par titre. */
export function parseCommonsImages(body: unknown): PlacePhoto[] {
  const pages = isRecord(body) && isRecord(body.query) ? body.query.pages : null;
  if (!isRecord(pages)) return [];
  const photos: PlacePhoto[] = [];
  for (const raw of Object.values(pages)) {
    if (!isRecord(raw) || typeof raw.title !== 'string' || !Array.isArray(raw.imageinfo)) continue;
    const info: unknown = raw.imageinfo[0];
    if (!isRecord(info) || typeof info.mime !== 'string' || !IMAGE_MIME.test(info.mime)) continue;
    const url = httpUrlOrNull(info.url);
    const pageUrl = httpUrlOrNull(info.descriptionurl);
    if (!url || !pageUrl) continue;
    const meta = isRecord(info.extmetadata) ? info.extmetadata : {};
    const field = (key: string) => {
      const entry = meta[key];
      return isRecord(entry) ? htmlToText(entry.value).slice(0, MAX_CREDIT) || null : null;
    };
    const thumb = httpUrlOrNull(info.thumburl);
    const width = typeof info.width === 'number' ? info.width : 0;
    // Vignette Commons : « …/480px-Nom.jpg » ; même fichier à 1280 px si l'original est plus large.
    const zoomUrl =
      thumb && width > ZOOM_WIDTH && /\/\d+px-[^/]+$/.test(thumb)
        ? thumb.replace(/\/\d+px-([^/]+)$/, `/${ZOOM_WIDTH}px-$1`)
        : url;
    photos.push({
      title: raw.title,
      thumbUrl: thumb ?? url,
      url,
      zoomUrl,
      pageUrl,
      author: field('Artist'),
      license: field('LicenseShortName'),
    });
  }
  return photos.sort((a, b) => a.title.localeCompare(b.title));
}

/** Lien vers un guide Wikivoyage. */
export function wikivoyageArticleUrl(lang: string, title: string): string {
  return `https://${lang}.wikivoyage.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

/** Guide Wikivoyage (français, sinon anglais) parmi les liens de sites d'une entité. */
export function wikivoyageOf(sitelinks: unknown): WikiGuide | null {
  if (!isRecord(sitelinks)) return null;
  for (const lang of ['fr', 'en']) {
    const link = sitelinks[`${lang}wikivoyage`];
    if (isRecord(link) && typeof link.title === 'string' && link.title.trim()) {
      return { title: link.title, url: wikivoyageArticleUrl(lang, link.title) };
    }
  }
  return null;
}

/** Guides Wikivoyage des entités d'une réponse `wbgetentities` (props `sitelinks`). */
export function parseWikivoyageGuides(body: unknown): Record<string, WikiGuide> {
  const guides: Record<string, WikiGuide> = {};
  if (!isRecord(body) || !isRecord(body.entities)) return guides;
  for (const [id, raw] of Object.entries(body.entities)) {
    const guide = isRecord(raw) ? wikivoyageOf(raw.sitelinks) : null;
    if (guide) guides[id] = guide;
  }
  return guides;
}

const OSM_TYPES: Record<string, string> = { N: 'node', W: 'way', R: 'relation' };

/** Requête Overpass des tags d'un élément OSM (`N123`, `W45`, `R6`), ou null si la référence est invalide. */
export function osmTagsQuery(ref: string): string | null {
  const m = /^([NWR])(\d{1,15})$/.exec(ref);
  if (!m) return null;
  return `[out:json][timeout:8];${OSM_TYPES[m[1] as string]}(${m[2]});out tags;`;
}

/** Tags textuels du premier élément d'une réponse Overpass, ou null. */
export function parseOsmTags(body: unknown): Record<string, string> | null {
  const first: unknown =
    isRecord(body) && Array.isArray(body.elements) ? body.elements[0] : undefined;
  if (!isRecord(first) || !isRecord(first.tags)) return null;
  const tags: Record<string, string> = {};
  for (const [k, v] of Object.entries(first.tags)) if (typeof v === 'string') tags[k] = v;
  return tags;
}

const pick = <T extends string>(value: string | undefined, allowed: readonly T[]): T | null =>
  allowed.find((a) => a === value?.trim().toLowerCase()) ?? null;

/** Informations pratiques d'un lieu d'après ses tags OSM ; null si aucune n'est connue. */
export function placePractical(tags: Record<string, string> | null): PlacePractical | null {
  if (!tags) return null;
  const fee = pick(tags.fee, ['yes', 'no'] as const);
  const practical: PlacePractical = {
    openingHours: textOrNull(tags.opening_hours),
    phone: textOrNull(tags.phone ?? tags['contact:phone']),
    website: httpUrlOrNull(tags.website ?? tags['contact:website']),
    fee: fee === 'yes' ? 'paid' : fee === 'no' ? 'free' : null,
    charge: textOrNull(tags.charge),
    wheelchair: pick(tags.wheelchair, ['yes', 'limited', 'no'] as const),
    reservation: pick(tags.reservation, ['required', 'recommended', 'yes', 'no'] as const),
  };
  return Object.values(practical).some((v) => v !== null) ? practical : null;
}
