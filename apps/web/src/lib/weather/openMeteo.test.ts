import { describe, expect, it, vi } from 'vitest';
import { aqiLabel, createForecastLoader, createWeatherLoader, weatherLabel } from './openMeteo.ts';

const FORECAST = {
  daily: {
    time: ['2026-11-29', '2026-11-30'],
    weather_code: [3, 61],
    temperature_2m_max: [12.4, 9.6],
    temperature_2m_min: [4.1, 2.2],
    precipitation_probability_max: [10, 80],
  },
};
const AIR = { current: { european_aqi: 32 } };

function fetcher() {
  return vi.fn(
    async (url: string) =>
      new Response(JSON.stringify(url.includes('air-quality') ? AIR : FORECAST)),
  );
}

const today = new Date('2026-11-29T09:00:00Z');

describe('createWeatherLoader', () => {
  it('prévision du jour du lieu et qualité de l’air actuelle', async () => {
    const f = fetcher();
    const load = createWeatherLoader(f as unknown as typeof fetch, () => today);
    expect(await load(48.8606, 2.3376, '2026-11-30')).toEqual({
      date: '2026-11-30',
      label: 'Pluie',
      tMax: 10,
      tMin: 2,
      rainChance: 80,
      aqi: 32,
      aqiLabel: 'correcte',
    });
    const forecastUrl = String(f.mock.calls.find((c) => !String(c[0]).includes('air'))![0]);
    expect(forecastUrl).toContain('https://api.open-meteo.com/v1/forecast?');
    expect(forecastUrl).toContain('latitude=48.86&longitude=2.34');
    expect(forecastUrl).toContain('timezone=auto');
  });

  it('sans date (idée) : aujourd’hui', async () => {
    const load = createWeatherLoader(fetcher() as unknown as typeof fetch, () => today);
    expect((await load(48.86, 2.34, null))?.date).toBe('2026-11-29');
  });

  it('sans date : le jour local du lieu (premier jour de la prévision), pas la date UTC', async () => {
    // 23 h 30 UTC le 28 : déjà le 29 à Tokyo ; la prévision (timezone=auto) commence au 29.
    const late = new Date('2026-11-28T23:30:00Z');
    const load = createWeatherLoader(fetcher() as unknown as typeof fetch, () => late);
    expect((await load(35.68, 139.69, null))?.date).toBe('2026-11-29');
  });

  it('date hors des 16 jours de prévision ou passée : rien, sans appel', async () => {
    const f = fetcher();
    const load = createWeatherLoader(f as unknown as typeof fetch, () => today);
    expect(await load(48.86, 2.34, '2026-12-20')).toBeNull();
    expect(await load(48.86, 2.34, '2026-11-20')).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it('mémorise par point arrondi et par date (une heure)', async () => {
    const f = fetcher();
    const load = createWeatherLoader(f as unknown as typeof fetch, () => today);
    await load(48.8606, 2.3376, '2026-11-29');
    await load(48.8611, 2.3381, '2026-11-29');
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('service indisponible : rien ; qualité de l’air absente : météo seule', async () => {
    const down = vi.fn(async () => new Response('x', { status: 503 }));
    expect(
      await createWeatherLoader(down as unknown as typeof fetch, () => today)(1, 2, null),
    ).toBeNull();
    const noAir = vi.fn(async (url: string) =>
      url.includes('air-quality')
        ? new Response('x', { status: 500 })
        : new Response(JSON.stringify(FORECAST)),
    );
    const w = await createWeatherLoader(noAir as unknown as typeof fetch, () => today)(1, 2, null);
    expect(w).toMatchObject({ label: 'Couvert', aqi: null, aqiLabel: null });
  });
});

describe('libellés', () => {
  it('codes météo WMO', () => {
    expect(weatherLabel(0)).toBe('Ensoleillé');
    expect(weatherLabel(2)).toBe('Éclaircies');
    expect(weatherLabel(45)).toBe('Brouillard');
    expect(weatherLabel(73)).toBe('Neige');
    expect(weatherLabel(95)).toBe('Orage');
    expect(weatherLabel(999)).toBe('Météo');
  });

  it('indice européen de qualité de l’air', () => {
    expect(aqiLabel(10)).toBe('bonne');
    expect(aqiLabel(55)).toBe('moyenne');
    expect(aqiLabel(70)).toBe('médiocre');
    expect(aqiLabel(90)).toBe('très médiocre');
    expect(aqiLabel(130)).toBe('extrêmement médiocre');
  });
});

describe('createForecastLoader (onglet Météo de la fiche)', () => {
  it('tous les jours de la prévision et qualité de l’air actuelle', async () => {
    const f = fetcher();
    const load = createForecastLoader(f as unknown as typeof fetch, () => today);
    expect(await load(48.8606, 2.3376)).toEqual({
      days: [
        { date: '2026-11-29', code: 3, label: 'Couvert', tMax: 12, tMin: 4, rainChance: 10 },
        { date: '2026-11-30', code: 61, label: 'Pluie', tMax: 10, tMin: 2, rainChance: 80 },
      ],
      aqi: 32,
      aqiLabel: 'correcte',
    });
  });

  it('mémorisé une heure par point ; échec oublié', async () => {
    const f = fetcher();
    const load = createForecastLoader(f as unknown as typeof fetch, () => today);
    await load(48.8606, 2.3376);
    await load(48.8611, 2.3379);
    expect(f).toHaveBeenCalledTimes(2);
    const failing = vi.fn(async () => new Response('', { status: 500 }));
    const loadFailing = createForecastLoader(failing as unknown as typeof fetch, () => today);
    expect(await loadFailing(1, 2)).toBeNull();
    await loadFailing(1, 2);
    expect(failing.mock.calls.length).toBe(4);
  });
});
