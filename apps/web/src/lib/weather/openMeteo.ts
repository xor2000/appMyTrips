/**
 * Météo et qualité de l'air d'un lieu (Open-Meteo, gratuit et sans clé pour un usage non
 * commercial), appelées par le navigateur à l'ouverture de la popup du lieu.
 */

export interface PlaceWeather {
  /** Jour de la prévision (AAAA-MM-JJ). */
  date: string;
  label: string;
  /** Températures arrondies, en °C. */
  tMax: number;
  tMin: number;
  /** Probabilité de pluie maximale du jour, en %, ou null. */
  rainChance: number | null;
  /** Indice européen de qualité de l'air actuel, ou null. */
  aqi: number | null;
  aqiLabel: string | null;
}

/** Prévision d'un jour (onglet Météo de la fiche « Informations »). */
export interface DayForecast {
  date: string;
  /** Code météo WMO. */
  code: number;
  label: string;
  tMax: number;
  tMin: number;
  rainChance: number | null;
}

/** Prévisions des jours à venir et qualité de l'air actuelle d'un lieu. */
export interface PlaceForecast {
  days: DayForecast[];
  aqi: number | null;
  aqiLabel: string | null;
}

/** Jours de prévision proposés par Open-Meteo. */
const FORECAST_DAYS = 16;
/** Durée de vie d'une réponse mémorisée. */
const CACHE_MS = 60 * 60 * 1000;

/** Libellé d'un code météo WMO (Open-Meteo `weather_code`). */
export function weatherLabel(code: number): string {
  if (code === 0) return 'Ensoleillé';
  if (code === 1 || code === 2) return 'Éclaircies';
  if (code === 3) return 'Couvert';
  if (code === 45 || code === 48) return 'Brouillard';
  if (code >= 51 && code <= 57) return 'Bruine';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'Pluie';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'Neige';
  if (code >= 95 && code <= 99) return 'Orage';
  return 'Météo';
}

/** Qualité de l'air selon l'indice européen (seuils de l'Agence européenne pour l'environnement). */
export function aqiLabel(aqi: number): string {
  if (aqi <= 20) return 'bonne';
  if (aqi <= 40) return 'correcte';
  if (aqi <= 60) return 'moyenne';
  if (aqi <= 80) return 'médiocre';
  if (aqi <= 100) return 'très médiocre';
  return 'extrêmement médiocre';
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

interface Forecast {
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: (number | null)[];
  };
}

/**
 * Chargeur mémorisé (point arrondi à 0,01°, soit environ 1 km, et date) : une popup rouverte ne
 * rappelle pas le service pendant une heure. `date` nulle (idée) : aujourd'hui.
 */
export function createWeatherLoader(
  fetcher: typeof fetch = fetch,
  now: () => Date = () => new Date(),
) {
  const cache = new Map<string, { at: number; value: Promise<PlaceWeather | null> }>();

  /** `date` nulle : le jour local du lieu, premier jour de la prévision (`timezone=auto`). */
  async function load(lat: number, lng: number, date: string | null): Promise<PlaceWeather | null> {
    const point = `latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}`;
    const [forecast, air] = await Promise.all([
      fetcher(
        `https://api.open-meteo.com/v1/forecast?${point}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=${FORECAST_DAYS}`,
      )
        .then((r) => (r.ok ? (r.json() as Promise<Forecast>) : null))
        .catch(() => null),
      fetcher(`https://air-quality-api.open-meteo.com/v1/air-quality?${point}&current=european_aqi`)
        .then((r) => (r.ok ? (r.json() as Promise<{ current?: { european_aqi?: number } }>) : null))
        .catch(() => null),
    ]);
    const daily = forecast?.daily;
    const day = date ?? daily?.time?.[0];
    const index = day ? (daily?.time?.indexOf(day) ?? -1) : -1;
    if (!daily || !day || index < 0) return null;
    const code = daily.weather_code?.[index];
    const max = daily.temperature_2m_max?.[index];
    const min = daily.temperature_2m_min?.[index];
    if (code === undefined || max === undefined || min === undefined) return null;
    const aqi = air?.current?.european_aqi;
    return {
      date: day,
      label: weatherLabel(code),
      tMax: Math.round(max),
      tMin: Math.round(min),
      rainChance: daily.precipitation_probability_max?.[index] ?? null,
      aqi: typeof aqi === 'number' ? Math.round(aqi) : null,
      aqiLabel: typeof aqi === 'number' ? aqiLabel(aqi) : null,
    };
  }

  return (lat: number, lng: number, date: string | null): Promise<PlaceWeather | null> => {
    // Date UTC : à un jour près du jour local du lieu, d'où la marge d'un jour de chaque côté.
    const today = isoDay(now());
    if (date !== null) {
      const ahead = dayDiff(today, date);
      if (ahead < -1 || ahead > FORECAST_DAYS) return Promise.resolve(null);
    }
    const key = `${lat.toFixed(2)},${lng.toFixed(2)},${date ?? 'today'}`;
    const hit = cache.get(key);
    if (hit && now().getTime() - hit.at < CACHE_MS) return hit.value;
    const value = load(lat, lng, date);
    cache.set(key, { at: now().getTime(), value });
    // Échec : oublié, pour réessayer à la prochaine ouverture.
    value.then((v) => v ?? cache.delete(key)).catch(() => cache.delete(key));
    return value;
  };
}

/** Chargeur partagé de l'application. */
export const loadPlaceWeather = createWeatherLoader();

/** Jours complets d'une réponse `daily` (un jour incomplet est ignoré). */
function forecastDays(forecast: Forecast | null): DayForecast[] {
  const daily = forecast?.daily;
  const days: DayForecast[] = [];
  for (const [i, date] of (daily?.time ?? []).entries()) {
    const code = daily?.weather_code?.[i];
    const max = daily?.temperature_2m_max?.[i];
    const min = daily?.temperature_2m_min?.[i];
    if (typeof code !== 'number' || typeof max !== 'number' || typeof min !== 'number') continue;
    days.push({
      date,
      code,
      label: weatherLabel(code),
      tMax: Math.round(max),
      tMin: Math.round(min),
      rainChance: daily?.precipitation_probability_max?.[i] ?? null,
    });
  }
  return days;
}

/**
 * Chargeur des prévisions sur 16 jours (onglet Météo de la fiche), mémorisé une heure par point
 * (arrondi à 0,01°) ; null si le service ne répond pas (oublié, pour réessayer).
 */
export function createForecastLoader(
  fetcher: typeof fetch = fetch,
  now: () => Date = () => new Date(),
) {
  const cache = new Map<string, { at: number; value: Promise<PlaceForecast | null> }>();

  async function load(lat: number, lng: number): Promise<PlaceForecast | null> {
    const point = `latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}`;
    const [forecast, air] = await Promise.all([
      fetcher(
        `https://api.open-meteo.com/v1/forecast?${point}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=${FORECAST_DAYS}`,
      )
        .then((r) => (r.ok ? (r.json() as Promise<Forecast>) : null))
        .catch(() => null),
      fetcher(`https://air-quality-api.open-meteo.com/v1/air-quality?${point}&current=european_aqi`)
        .then((r) => (r.ok ? (r.json() as Promise<{ current?: { european_aqi?: number } }>) : null))
        .catch(() => null),
    ]);
    const days = forecastDays(forecast);
    if (days.length === 0) return null;
    const aqi = air?.current?.european_aqi;
    return {
      days,
      aqi: typeof aqi === 'number' ? Math.round(aqi) : null,
      aqiLabel: typeof aqi === 'number' ? aqiLabel(aqi) : null,
    };
  }

  return (lat: number, lng: number): Promise<PlaceForecast | null> => {
    const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const hit = cache.get(key);
    if (hit && now().getTime() - hit.at < CACHE_MS) return hit.value;
    const value = load(lat, lng);
    cache.set(key, { at: now().getTime(), value });
    value.then((v) => v ?? cache.delete(key)).catch(() => cache.delete(key));
    return value;
  };
}

/** Chargeur partagé des prévisions. */
export const loadPlaceForecast = createForecastLoader();
