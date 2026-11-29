import type { LatLng } from '../step/timeline';

/**
 * Export KML pour Google My Maps (« Ajouter un calque › Importer ») : un repère par lieu et, en
 * option, une ligne par trajet. Fonction pure, appelée dans le navigateur (le fichier est
 * téléchargé sans passer par l'API).
 */

export interface KmlPlace {
  name: string;
  lat: number;
  lng: number;
  /** Texte libre (retours à la ligne gardés). */
  description?: string;
  /** Couleur du repère, `#rrggbb`. */
  color?: string;
}

export interface KmlLine {
  name: string;
  points: LatLng[];
  /** Couleur de la ligne, `#rrggbb`. */
  color?: string;
}

export interface KmlDocument {
  name: string;
  places: KmlPlace[];
  lines: KmlLine[];
}

/** Caractères interdits en XML 1.0 : contrôles (sauf tabulation, LF, CR) et demi-paires isolées. */
const INVALID_XML =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

const escapeXml = (s: string) =>
  s
    .replace(INVALID_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Coordonnée KML : 6 décimales au plus (environ 10 cm), sans zéros inutiles. */
const coord = (v: number) => String(Number(v.toFixed(6)));

/** `#rrggbb` en couleur KML `aabbggrr` (opaque) ; null si la couleur est invalide. */
export function kmlColor(hex: string): string | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return null;
  return `ff${m[3]}${m[2]}${m[1]}`.toLowerCase();
}

/** Document KML complet. Les styles sont partagés par couleur. */
export function toKml(doc: KmlDocument): string {
  const styles = new Map<string, string>();
  const styleId = (kind: 'p' | 'l', hex: string | undefined) => {
    const color = hex ? kmlColor(hex) : null;
    if (!color) return null;
    const id = `${kind}-${color}`;
    if (!styles.has(id)) {
      styles.set(
        id,
        kind === 'p'
          ? `<Style id="${id}"><IconStyle><color>${color}</color></IconStyle></Style>`
          : `<Style id="${id}"><LineStyle><color>${color}</color><width>4</width></LineStyle></Style>`,
      );
    }
    return id;
  };

  const marks: string[] = [];
  for (const p of doc.places) {
    const style = styleId('p', p.color);
    marks.push(
      [
        '<Placemark>',
        `<name>${escapeXml(p.name)}</name>`,
        p.description ? `<description>${escapeXml(p.description)}</description>` : '',
        style ? `<styleUrl>#${style}</styleUrl>` : '',
        `<Point><coordinates>${coord(p.lng)},${coord(p.lat)}</coordinates></Point>`,
        '</Placemark>',
      ].join(''),
    );
  }
  for (const line of doc.lines) {
    if (line.points.length < 2) continue;
    const style = styleId('l', line.color);
    const coords = line.points.map((pt) => `${coord(pt.lng)},${coord(pt.lat)}`).join(' ');
    marks.push(
      [
        '<Placemark>',
        `<name>${escapeXml(line.name)}</name>`,
        style ? `<styleUrl>#${style}</styleUrl>` : '',
        `<LineString><tessellate>1</tessellate><coordinates>${coords}</coordinates></LineString>`,
        '</Placemark>',
      ].join(''),
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2">',
    '<Document>',
    `<name>${escapeXml(doc.name)}</name>`,
    ...styles.values(),
    ...marks,
    '</Document>',
    '</kml>',
    '',
  ].join('\n');
}

/** Durée lisible : « 45 min », « 2 h », « 2 h 30 ». */
function durationLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

export interface PlaceDescriptionInput {
  /** Horaires calculés du jour (HH:mm), absents pour une idée. */
  start?: string | null;
  end?: string | null;
  durationMin?: number | null;
  address?: string | null;
  bookingRef?: string | null;
  bookingUrl?: string | null;
  openingHours?: string | null;
  notes?: string | null;
}

/** Description d'un repère : horaire et durée, adresse, réservation, horaires d'ouverture, notes. */
export function placeDescription(p: PlaceDescriptionInput): string {
  const duration = p.durationMin ? durationLabel(p.durationMin) : null;
  const when =
    p.start && p.end
      ? `${p.start} → ${p.end}${duration ? ` (${duration})` : ''}`
      : (duration ?? null);
  return [
    when,
    p.address,
    p.bookingRef ? `Réservation : ${p.bookingRef}` : null,
    p.bookingUrl,
    p.openingHours ? `Horaires : ${p.openingHours}` : null,
    p.notes?.trim() || null,
  ]
    .filter((s): s is string => typeof s === 'string' && s.trim() !== '')
    .join('\n');
}
