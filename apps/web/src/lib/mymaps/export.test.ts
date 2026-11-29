import type { Leg, Step, Stay } from '@mytrips/core';
import { describe, expect, it } from 'vitest';
import { buildDayViews } from '#lib/trips/dayViews.ts';
import {
  dayKmlDocument,
  ideasKmlDocument,
  kmlFileName,
  type MyMapsExportOptions,
} from './export.ts';

const ALL: MyMapsExportOptions = { legs: true, details: true, colors: true, numbered: false };

function step(over: Partial<Step>): Step {
  return {
    id: 's',
    tripId: 't',
    dayId: 'd1',
    parentId: null,
    position: 'a0',
    kind: 'step',
    type: 'museum',
    name: 'Lieu',
    lat: 48.86,
    lng: 2.33,
    address: null,
    exitLat: null,
    exitLng: null,
    durationMin: 60,
    fixedStart: null,
    timezone: 'Europe/Paris',
    openingHours: null,
    osmRef: null,
    bookingRef: null,
    bookingUrl: null,
    notes: '',
    icon: null,
    color: null,
    gpx: null,
    useElevation: false,
    durationManual: false,
    ...over,
  } as Step;
}

const day = { id: 'd1', tripId: 't', date: '2026-07-12', dayStart: null, dayEnd: null, notes: '' };
/** Couleurs du thème lues par la page ; ici une table fixe. */
const colorOf = (cssVar: string) =>
  ({ '--type-museum': '#c4458a', '--type-food': '#e07a2f', '--leg-1': '#0f766e' })[cssVar];

function view(steps: Step[], legs: Leg[] = [], stays: Stay[] = []) {
  const items = steps.map((s) => ({
    key: s.id,
    kind: 'step' as const,
    start: { time: s.id === 'a' ? '09:30' : '12:40', dayOffset: 0 },
    end: { time: s.id === 'a' ? '11:30' : '14:00', dayOffset: 0 },
    timezone: 'Europe/Paris',
    freeBeforeMin: 0,
    issues: [],
  }));
  return buildDayViews(
    { days: [day as never], steps, stays, legs },
    new Map([['d1', { items }]]),
  )[0]!;
}

const A = step({
  id: 'a',
  name: 'Musée d’Orsay',
  position: 'a0',
  notes: 'Entrée C',
  durationMin: 120,
});
const B = step({
  id: 'b',
  name: 'Le Procope',
  type: 'restaurant',
  position: 'a1',
  lat: 48.853,
  lng: 2.338,
});

describe('dayKmlDocument', () => {
  it('un repère par lieu, dans l’ordre, avec horaires, notes et couleur de catégorie', () => {
    const doc = dayKmlDocument(view([A, B]), 'Samedi 12 juillet', ALL, colorOf);
    expect(doc.name).toBe('Samedi 12 juillet');
    expect(doc.places.map((p) => p.name)).toEqual(['Musée d’Orsay', 'Le Procope']);
    expect(doc.places[0]).toMatchObject({ lat: 48.86, lng: 2.33, color: '#c4458a' });
    expect(doc.places[0]!.description).toBe('09:30 → 11:30 (2 h)\nEntrée C');
    expect(doc.places[1]!.color).toBe('#e07a2f');
  });

  it('options : sans détails, sans couleurs, numéroté', () => {
    const doc = dayKmlDocument(
      view([A, B]),
      'J',
      { legs: false, details: false, colors: false, numbered: true },
      colorOf,
    );
    expect(doc.places.map((p) => p.name)).toEqual(['1. Musée d’Orsay', '2. Le Procope']);
    expect(doc.places.every((p) => p.description === undefined && p.color === undefined)).toBe(
      true,
    );
  });

  it('trajets : une ligne par trajet existant, nommée par le mode et la durée', () => {
    const leg = {
      id: 'l1',
      tripId: 't',
      fromKey: 'a',
      toKey: 'b',
      mode: 'walk',
      distanceM: 1200,
      durationMin: 15,
      geometry: null,
      color: null,
    } as unknown as Leg;
    const doc = dayKmlDocument(view([A, B], [leg]), 'J', ALL, colorOf);
    expect(doc.lines).toEqual([
      {
        name: 'Marche · 15 min',
        color: '#0f766e',
        points: [
          { lat: 48.86, lng: 2.33 },
          { lat: 48.853, lng: 2.338 },
        ],
      },
    ]);
    expect(
      dayKmlDocument(view([A, B], [leg]), 'J', { ...ALL, legs: false }, colorOf).lines,
    ).toEqual([]);
  });

  it('étapes d’un dossier : exportées, le dossier indiqué dans la description', () => {
    const G = step({ id: 'g', kind: 'group', type: null, name: 'Matin', lat: null, lng: null });
    const C = step({ id: 'a', parentId: 'g', name: 'Musée d’Orsay' });
    const doc = dayKmlDocument(view([G, C]), 'J', ALL, colorOf);
    expect(doc.places.map((p) => p.name)).toEqual(['Musée d’Orsay']);
    expect(doc.places[0]!.description).toContain('Dossier : Matin');
  });
});

describe('ideasKmlDocument', () => {
  it('idées triées (dossiers dépliés), sans horaires', () => {
    const G = step({
      id: 'g',
      dayId: null,
      kind: 'group',
      type: null,
      name: 'Musées',
      position: 'a1',
      lat: null,
      lng: null,
    });
    const I1 = step({ id: 'i1', dayId: null, name: 'Atomium', position: 'a0', durationMin: 60 });
    const I2 = step({ id: 'i2', dayId: null, parentId: 'g', name: 'Magritte', position: 'a0' });
    const doc = ideasKmlDocument([G, I2, I1], 'Idées', { ...ALL, numbered: true }, colorOf);
    expect(doc.places.map((p) => p.name)).toEqual(['1. Atomium', '2. Magritte']);
    expect(doc.places[0]!.description).toBe('1 h');
    expect(doc.places[1]!.description).toBe('1 h\nDossier : Musées');
    expect(doc.lines).toEqual([]);
  });
});

describe('kmlFileName', () => {
  it('nom de fichier sûr, préfixé et en .kml', () => {
    expect(kmlFileName('Voyage à Paris', '2026-07-12')).toBe('voyage-a-paris-2026-07-12.kml');
    expect(kmlFileName('Voyage à Paris', 'idées')).toBe('voyage-a-paris-idees.kml');
    expect(kmlFileName('***', 'idées')).toBe('mytrips-idees.kml');
  });
});
