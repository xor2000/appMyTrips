/**
 * Horaires d'ouverture au format OpenStreetMap (`opening_hours`), sous-ensemble courant :
 * jours et plages de jours (`Mo-Fr`, `Sa-Mo`, `Mo,We`), plages horaires multiples
 * (`09:00-12:00,14:00-18:00`, fin après minuit acceptée), `off` / `closed`, `24/7`, règles
 * séparées par `;` (la dernière l'emporte pour les jours qu'elle décrit) ou règles additionnelles
 * séparées par `, ` (elles s'ajoutent). Les jours fériés (`PH`) et vacances scolaires (`SH`) sont
 * ignorés. Tout autre format (mois, semaines, lever du soleil, commentaires…) n'est pas compris :
 * l'analyse renvoie alors null, et la vérification « inconnu », pour ne jamais donner une fausse
 * alerte.
 */

/** Plage d'ouverture en minutes depuis minuit du jour (`to` peut dépasser 1440). */
export interface OpeningRange {
  from: number;
  to: number;
}

/** Plages d'ouverture de chaque jour de la semaine, lundi (0) à dimanche (6). */
export type OpeningWeek = OpeningRange[][];

const DAYS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
const DAY_RE = '(?:mo|tu|we|th|fr|sa|su)';
const DAY_ITEM = new RegExp(`^(${DAY_RE})(?:-(${DAY_RE}))?$`);
const TIME_ITEM = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/;
/** Fin d'une règle (heure ou mot-clé) suivie d'une règle additionnelle commençant par un jour. */
const ADDITIONAL = new RegExp(`(?<=\\d|off|closed)\\s*,\\s*(?=(?:${DAY_RE}|ph|sh)\\b)`);

interface Rule {
  /** Jours décrits ; null : tous les jours. */
  days: number[] | null;
  /** Plages ; tableau vide : fermé. */
  ranges: OpeningRange[];
  additional: boolean;
}

function minutes(h: string, m: string): number | null {
  const hours = Number(h);
  const mins = Number(m);
  if (hours > 24 || mins > 59 || (hours === 24 && mins > 0)) return null;
  return hours * 60 + mins;
}

/** Liste de jours (`Mo-Fr,Su`), sans `PH`/`SH` ; null si un élément n'est pas compris. */
function parseDays(text: string): { days: number[]; holidaysOnly: boolean } | null {
  const days = new Set<number>();
  let holidays = false;
  for (const item of text.split(',')) {
    const part = item.trim();
    if (part === 'ph' || part === 'sh') {
      holidays = true;
      continue;
    }
    const match = DAY_ITEM.exec(part);
    if (!match) return null;
    const start = DAYS.indexOf(match[1] as string);
    const end = match[2] ? DAYS.indexOf(match[2]) : start;
    for (let d = start; ; d = (d + 1) % 7) {
      days.add(d);
      if (d === end) break;
    }
  }
  return { days: [...days], holidaysOnly: holidays && days.size === 0 };
}

function parseTimes(text: string): OpeningRange[] | null {
  const ranges: OpeningRange[] = [];
  for (const item of text.split(',')) {
    const match = TIME_ITEM.exec(item.trim());
    if (!match) return null;
    const from = minutes(match[1] as string, match[2] as string);
    let to = minutes(match[3] as string, match[4] as string);
    if (from === null || to === null || from >= 1440) return null;
    if (to <= from) to += 1440;
    ranges.push({ from, to });
  }
  return ranges;
}

/** Une règle ; `skip` pour une règle réservée aux jours fériés ou aux vacances. */
function parseRule(text: string, additional: boolean): Rule | 'skip' | null {
  if (text === '24/7') return { days: null, ranges: [{ from: 0, to: 1440 }], additional };
  // Sélecteur de jours (premier mot, sans chiffre) puis horaires ou mot-clé.
  const match = /^([a-z,\s-]*?[a-z])?\s*(\d.*|off|closed)?$/.exec(text);
  if (!match || (!match[1] && !match[2])) return null;
  // « SH Mo … », « PH Su … » : règle des vacances ou des jours fériés, ignorée.
  if (match[1] && /^(ph|sh)\s+[a-z]/.test(match[1])) return 'skip';
  const dayText = match[1]?.replace(/\s+/g, '');
  if (dayText === 'off' || dayText === 'closed') {
    return { days: null, ranges: [], additional };
  }
  let days: number[] | null = null;
  if (dayText) {
    const parsed = parseDays(dayText);
    if (!parsed) return null;
    if (parsed.holidaysOnly) return 'skip';
    days = parsed.days;
  }
  const time = match[2];
  if (!time) return { days, ranges: [{ from: 0, to: 1440 }], additional };
  if (time === 'off' || time === 'closed') return { days, ranges: [], additional };
  const ranges = parseTimes(time);
  return ranges ? { days, ranges, additional } : null;
}

/** Semaine d'ouverture, ou null si le texte n'est pas compris (ou ne décrit aucun jour). */
export function parseOpeningHours(text: string | null | undefined): OpeningWeek | null {
  if (!text) return null;
  const normalized = text.trim().toLowerCase();
  if (normalized === '') return null;
  const rules: Rule[] = [];
  for (const block of normalized.split(';')) {
    const trimmed = block.trim();
    if (trimmed === '') continue;
    const parts = trimmed.split(ADDITIONAL);
    for (const [i, part] of parts.entries()) {
      const rule = parseRule(part.trim().replace(/\s*-\s*/g, '-'), i > 0);
      if (rule === null) return null;
      if (rule !== 'skip') rules.push(rule);
    }
  }
  if (rules.length === 0) return null;
  const week: OpeningWeek = Array.from({ length: 7 }, () => []);
  for (const rule of rules) {
    for (const day of rule.days ?? [0, 1, 2, 3, 4, 5, 6]) {
      week[day] = rule.additional ? [...(week[day] ?? []), ...rule.ranges] : [...rule.ranges];
    }
  }
  for (const ranges of week) ranges.sort((a, b) => a.from - b.from);
  return week;
}

/** Plages contiguës ou qui se chevauchent, réunies. */
function mergeRanges(ranges: OpeningRange[]): OpeningRange[] {
  const merged: OpeningRange[] = [];
  for (const r of [...ranges].sort((a, b) => a.from - b.from)) {
    const last = merged[merged.length - 1];
    if (last && r.from <= last.to) last.to = Math.max(last.to, r.to);
    else merged.push({ ...r });
  }
  return merged;
}

/**
 * Horaires lisibles de chaque jour, lundi à dimanche (« 09:00–12:00, 14:00–18:00 », « Fermé »,
 * « 24 h/24 »), ou null si le texte n'est pas compris.
 */
export function openingWeekLines(text: string | null | undefined): string[] | null {
  const week = parseOpeningHours(text);
  if (!week) return null;
  return week.map((ranges) => {
    const merged = mergeRanges(ranges);
    if (merged.length === 0) return 'Fermé';
    if (merged.length === 1 && merged[0]?.from === 0 && merged[0].to >= 1440) return '24 h/24';
    return merged.map((r) => `${hhmm(r.from)}–${hhmm(r.to)}`).join(', ');
  });
}

/** Résultat de la comparaison d'une visite avec les horaires d'ouverture. */
export type OpeningStatus =
  | { kind: 'unknown' }
  | { kind: 'open' }
  /** Fermé toute la journée. */
  | { kind: 'closed_day' }
  /** Arrivée avant l'ouverture (ou pendant une pause) : ouvre à `at`. */
  | { kind: 'opens_later'; at: string }
  /** Visite qui déborde sur la fermeture, ou arrivée après : ferme à `at`. */
  | { kind: 'closes_early'; at: string };

const hhmm = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

const toMin = (t: { time: string; dayOffset: number }) => {
  const [h, m] = t.time.split(':').map(Number);
  return t.dayOffset * 1440 + (h ?? 0) * 60 + (m ?? 0);
};

/** Jour de la semaine (0 = lundi) d'une date « AAAA-MM-JJ », ou null. */
function weekday(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return (d.getUTCDay() + 6) % 7;
}

/** Le lieu ouvre-t-il ce jour-là (au moins une plage) ? null si les horaires ne sont pas compris. */
export function isOpenOnDate(hours: string | null | undefined, date: string): boolean | null {
  return isWeekOpenOnDate(parseOpeningHours(hours), date);
}

/** Variante de `isOpenOnDate` pour une semaine déjà analysée (null : non comprise). */
export function isWeekOpenOnDate(week: OpeningWeek | null, date: string): boolean | null {
  const day = weekday(date);
  if (!week || day === null) return null;
  return (week[day]?.length ?? 0) > 0;
}

/**
 * Compare une visite (début et fin en heure locale du lieu, relatives à `date`) avec ses horaires
 * d'ouverture. Les plages de la veille qui passent minuit et celles du lendemain sont prises en
 * compte.
 */
export function checkOpening(
  hours: string | null | undefined,
  date: string,
  start: { time: string; dayOffset: number },
  end: { time: string; dayOffset: number },
): OpeningStatus {
  return checkOpeningWeek(parseOpeningHours(hours), date, start, end);
}

/** Variante de `checkOpening` pour une semaine déjà analysée (null : non comprise). */
export function checkOpeningWeek(
  week: OpeningWeek | null,
  date: string,
  start: { time: string; dayOffset: number },
  end: { time: string; dayOffset: number },
): OpeningStatus {
  const base = weekday(date);
  if (!week || base === null) return { kind: 'unknown' };
  const s = toMin(start);
  const e = Math.max(s, toMin(end));
  const visitDay = Math.floor(s / 1440);
  // Plages de la veille, du jour de la visite et du lendemain, sur l'axe des minutes de `date`.
  const raw: OpeningRange[] = [];
  for (const offset of [visitDay - 1, visitDay, visitDay + 1]) {
    const day = (((base + offset) % 7) + 7) % 7;
    for (const r of week[day] ?? []) {
      raw.push({ from: r.from + offset * 1440, to: r.to + offset * 1440 });
    }
  }
  // Plages contiguës ou qui se chevauchent fusionnées (24/7, « 09:00-12:00,12:00-18:00 »).
  const ranges = mergeRanges(raw);
  const containing = ranges.find((r) => r.from <= s && s < r.to);
  if (containing) {
    return e <= containing.to
      ? { kind: 'open' }
      : { kind: 'closes_early', at: hhmm(containing.to) };
  }
  const dayStart = visitDay * 1440;
  const sameDay = ranges.filter((r) => r.to > dayStart && r.from < dayStart + 1440);
  if (sameDay.length === 0) return { kind: 'closed_day' };
  const next = sameDay.find((r) => r.from > s);
  if (next) return { kind: 'opens_later', at: hhmm(next.from) };
  const last = sameDay[sameDay.length - 1] as OpeningRange;
  return { kind: 'closes_early', at: hhmm(last.to) };
}
