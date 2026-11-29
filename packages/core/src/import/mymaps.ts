import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { z } from 'zod';

/**
 * Import de lieux depuis Google My Maps, vers les idées d'un voyage.
 *
 * My Maps exporte une carte entière en KML/KMZ (menu ⋮ > « Exporter au format KML/KMZ », case
 * « Exporter au format .KML au lieu de .KMZ ») et un calque seul en CSV (menu du calque >
 * « Exporter les données » > CSV) : colonne `WKT` (« POINT (longitude latitude) »), nom,
 * description, puis les colonnes du tableau de données du calque. L'analyse se fait dans le
 * navigateur ; l'API ne valide que le résultat (`IdeasImport`).
 */

/** Nombre maximal de lieux par import. */
export const MYMAPS_IMPORT_MAX = 500;

const NAME_MAX = 200;
/** Notes importées : bornées pour garder la requête d'import petite (500 lieux). */
const NOTES_MAX = 2000;
const UNNAMED = 'Lieu sans nom';
/** Marque d'ordre des octets en tête de fichier (exports Excel, Google…). */
const LEADING_BOM = new RegExp(`^${String.fromCharCode(0xfeff)}`);

/** Lieu prêt à devenir une idée. */
export interface ImportedPlace {
  name: string;
  lat: number;
  lng: number;
  notes: string;
}

export interface MyMapsImport {
  places: ImportedPlace[];
  /** Éléments ignorés : lignes, polygones, coordonnées absentes ou invalides. */
  skipped: number;
}

export type MyMapsImportErrorCode =
  'empty' | 'no_coordinates' | 'no_points' | 'too_many' | 'invalid_kml' | 'kmz';

const MESSAGES: Record<MyMapsImportErrorCode, string> = {
  empty: 'Fichier vide.',
  no_coordinates:
    'Aucune colonne de coordonnées : il faut une colonne « WKT » (export CSV de My Maps) ou des colonnes « latitude » et « longitude ».',
  no_points: 'Aucun point à importer dans ce fichier (seuls les repères ponctuels sont importés).',
  too_many: `Trop de lieux : ${MYMAPS_IMPORT_MAX} au plus par import.`,
  invalid_kml: 'Fichier KML illisible (XML invalide).',
  kmz: 'Fichier KMZ (compressé) non pris en charge : dans My Maps, exportez la carte en cochant « Exporter au format .KML au lieu de .KMZ », ou exportez un calque en CSV.',
};

export class MyMapsImportError extends Error {
  constructor(readonly code: MyMapsImportErrorCode) {
    super(MESSAGES[code]);
    this.name = 'MyMapsImportError';
  }
}

const validLat = (v: number) => Number.isFinite(v) && v >= -90 && v <= 90;
const validLng = (v: number) => Number.isFinite(v) && v >= -180 && v <= 180;

function cleanName(raw: string | undefined): string {
  const name = (raw ?? '').replace(/\s+/g, ' ').trim();
  return name ? name.slice(0, NAME_MAX).trim() : UNNAMED;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/**
 * Description My Maps en texte : images « {{lien|taille}} » (accolade finale parfois absente)
 * remplacées par leur lien, `<br>` en retour à la ligne, autres balises retirées, entités décodées.
 */
export function descriptionToText(raw: string): string {
  // Coupée avant les expressions régulières : une description géante ou piégée reste rapide.
  // Classes de caractères exclusives (pas de « { » dans le lien, pas de « < » dans une balise) :
  // pas de retour en arrière coûteux sur des accolades ou chevrons sans fin.
  return raw
    .slice(0, NOTES_MAX * 4)
    .replace(/\{\{\s*([^\s|{}]+)\s*(?:\|[^{}]*)?\}\}?/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^<>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
      if (code[0] === '#') {
        const n =
          code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
      }
      return ENTITIES[code.toLowerCase()] ?? all;
    })
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Notes d'un lieu : description, puis une ligne « Colonne : valeur » par donnée non vide. */
function buildNotes(description: string, extra: [string, string][]): string {
  const lines = [descriptionToText(description)];
  for (const [key, value] of extra) {
    const v = value.trim();
    if (key.trim() && v) lines.push(`${key.trim()} : ${v}`);
  }
  return lines.filter(Boolean).join('\n').slice(0, NOTES_MAX);
}

function finish(places: ImportedPlace[], skipped: number): MyMapsImport {
  if (places.length === 0) throw new MyMapsImportError('no_points');
  if (places.length > MYMAPS_IMPORT_MAX) throw new MyMapsImportError('too_many');
  return { places, skipped };
}

// ---------------------------------------------------------------------------------------------
// CSV

/** Séparateur de la ligne d'en-tête (hors guillemets) : point-virgule s'il domine, sinon virgule. */
function detectDelimiter(text: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  let fieldStart = true;
  for (const ch of text) {
    const atStart = fieldStart;
    fieldStart = !quoted && (ch === ',' || ch === ';');
    // Un guillemet n'ouvre une citation qu'en début de champ (sinon c'est un caractère du texte).
    if (ch === '"' && (quoted || atStart)) quoted = !quoted;
    else if (!quoted && ch === '\n') break;
    else if (!quoted && ch === ',') commas++;
    else if (!quoted && ch === ';') semicolons++;
  }
  return semicolons > commas ? ';' : ',';
}

/** Lignes d'un CSV (RFC 4180 : guillemets, guillemets doublés, retours à la ligne cités). */
function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

function findColumn(headers: string[], names: string[]): number {
  return headers.findIndex((h) => names.includes(norm(h)));
}

/** Nombre décimal, virgule décimale acceptée (« 48,85 »). */
const toNumber = (s: string | undefined) => (s?.trim() ? Number(s.trim().replace(',', '.')) : NaN);

/** Point WKT « POINT (lng lat) », « POINT Z (lng lat alt) »… ; null pour tout autre géométrie. */
function parseWktPoint(wkt: string): { lat: number; lng: number } | null {
  const m =
    /^\s*POINT\s*(?:Z|M|ZM)?\s*\(\s*(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)(?:\s+[-\d.eE+]+)*\s*\)\s*$/i.exec(
      wkt,
    );
  if (!m) return null;
  return { lng: Number(m[1]), lat: Number(m[2]) };
}

/** CSV exporté d'un calque My Maps (WKT), ou tableau avec colonnes latitude / longitude. */
export function parseMyMapsCsv(text: string): MyMapsImport {
  const clean = text.replace(LEADING_BOM, '');
  if (!clean.trim()) throw new MyMapsImportError('empty');
  const [headers = [], ...rows] = parseCsvRows(clean, detectDelimiter(clean));

  const wkt = findColumn(headers, ['wkt']);
  const lat = findColumn(headers, ['latitude', 'lat']);
  const lng = findColumn(headers, ['longitude', 'lng', 'lon', 'long']);
  if (wkt < 0 && (lat < 0 || lng < 0)) throw new MyMapsImportError('no_coordinates');
  const name = findColumn(headers, ['nom', 'name', 'titre', 'title']);
  const description = findColumn(headers, ['description']);
  const used = new Set([wkt, lat, lng, name, description]);

  const places: ImportedPlace[] = [];
  let skipped = 0;
  for (const row of rows) {
    const point =
      wkt >= 0
        ? parseWktPoint(row[wkt] ?? '')
        : { lat: toNumber(row[lat]), lng: toNumber(row[lng]) };
    if (!point || !validLat(point.lat) || !validLng(point.lng)) {
      skipped++;
      continue;
    }
    const extra = headers
      .map((h, i) => [h, row[i] ?? ''] as [string, string])
      .filter((_, i) => !used.has(i));
    places.push({
      name: cleanName(name >= 0 ? row[name] : undefined),
      lat: point.lat,
      lng: point.lng,
      notes: buildNotes(description >= 0 ? (row[description] ?? '') : '', extra),
    });
  }
  return finish(places, skipped);
}

// ---------------------------------------------------------------------------------------------
// KML

type XmlNode = Record<string, unknown>;

const asArray = <T>(v: T | T[] | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v];

/** Texte d'un nœud (chaîne, nombre ou objet avec `#text` / CDATA). */
function textOf(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (typeof v === 'object') {
    const node = v as XmlNode;
    return textOf(node['#text'] ?? node['__cdata'] ?? '');
  }
  return '';
}

/** Tous les repères (Placemark), à toute profondeur (Document, Folder…), dans l'ordre. */
function collectPlacemarks(node: unknown, out: XmlNode[]) {
  if (!node || typeof node !== 'object') return;
  for (const [key, value] of Object.entries(node as XmlNode)) {
    if (key.startsWith('@_') || key === '#text') continue;
    for (const child of asArray(value)) {
      if (key === 'Placemark') out.push(child as XmlNode);
      else collectPlacemarks(child, out);
    }
  }
}

/** Repères ponctuels d'un fichier KML (toute la carte : tous les calques). */
export function parseMyMapsKml(xml: string): MyMapsImport {
  if (!xml.trim()) throw new MyMapsImportError('empty');
  if (XMLValidator.validate(xml) !== true) throw new MyMapsImportError('invalid_kml');
  const doc = new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: true,
    cdataPropName: '__cdata',
    parseTagValue: false,
  }).parse(xml) as XmlNode;

  const placemarks: XmlNode[] = [];
  collectPlacemarks(doc, placemarks);
  const places: ImportedPlace[] = [];
  let skipped = 0;
  for (const pm of placemarks) {
    const point = asArray(pm.Point as XmlNode | XmlNode[])[0];
    const [lngText, latText] = textOf(point?.coordinates).trim().split(',');
    const lat = toNumber(latText);
    const lng = toNumber(lngText);
    if (!point || !validLat(lat) || !validLng(lng)) {
      skipped++;
      continue;
    }
    const data = asArray((pm.ExtendedData as XmlNode | undefined)?.Data as XmlNode | XmlNode[]);
    const extra = data.map((d) => [String(d['@_name'] ?? ''), textOf(d.value)] as [string, string]);
    places.push({
      name: cleanName(textOf(pm.name)),
      lat,
      lng,
      notes: buildNotes(textOf(pm.description), extra),
    });
  }
  return finish(places, skipped);
}

// ---------------------------------------------------------------------------------------------

/** Analyse un fichier exporté de My Maps : KML ou CSV (d'après l'extension, sinon le contenu). */
export function parseMyMapsFile(fileName: string, content: string): MyMapsImport {
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase();
  if (ext === 'kmz' || content.startsWith('PK\u0003\u0004')) throw new MyMapsImportError('kmz');
  const text = content.replace(LEADING_BOM, '');
  if (ext === 'kml' || (ext !== 'csv' && /^\s*(<\?xml|<kml)/i.test(text))) {
    return parseMyMapsKml(text);
  }
  return parseMyMapsCsv(content);
}

/**
 * Import dans les idées (`dayId` nul) ou dans un jour : dans un dossier existant de cette liste, à
 * sa racine, ou dans un nouveau dossier.
 */
export const IdeasImport = z
  .object({
    dayId: z.uuid().nullable().default(null),
    parentId: z.uuid().nullable().default(null),
    newGroup: z
      .object({ name: z.string().trim().min(1, 'Nom obligatoire').max(NAME_MAX) })
      .optional(),
    places: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(NAME_MAX),
          lat: z.number().min(-90).max(90),
          lng: z.number().min(-180).max(180),
          notes: z.string().max(NOTES_MAX).default(''),
        }),
      )
      .min(1)
      .max(MYMAPS_IMPORT_MAX),
  })
  .refine((v) => !(v.parentId && v.newGroup), {
    message: 'Dossier existant ou nouveau dossier, pas les deux',
    path: ['newGroup'],
  });
export type IdeasImport = z.infer<typeof IdeasImport>;
export type IdeasImportInput = z.input<typeof IdeasImport>;
