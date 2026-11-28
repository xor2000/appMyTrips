import { describe, expect, it } from 'vitest';
import {
  ZONE_MAX_POINTS,
  ZONE_OPACITY_DEFAULT,
  ZoneCreate,
  ZonePatch,
  zoneAreaM2,
  zonePerimeterM,
} from './zone';

/** Carré de 0,01° de côté à l'équateur (environ 1,11 km de côté). */
const SQUARE: [number, number][] = [
  [0, 0],
  [0.01, 0],
  [0.01, 0.01],
  [0, 0.01],
];

describe('ZoneCreate', () => {
  it('valeurs par défaut : description vide, première couleur, opacité par défaut', () => {
    const z = ZoneCreate.parse({ name: '  Éviter  ', points: SQUARE });
    expect(z).toEqual({
      name: 'Éviter',
      description: '',
      color: 0,
      opacity: ZONE_OPACITY_DEFAULT,
      points: SQUARE,
    });
    expect(ZONE_OPACITY_DEFAULT).toBeGreaterThan(0.1);
    expect(ZONE_OPACITY_DEFAULT).toBeLessThan(0.8);
  });

  it('nom obligatoire', () => {
    expect(ZoneCreate.safeParse({ name: '  ', points: SQUARE }).success).toBe(false);
  });

  it('au moins trois sommets distincts', () => {
    expect(ZoneCreate.safeParse({ name: 'Z', points: SQUARE.slice(0, 2) }).success).toBe(false);
    const doubled: [number, number][] = [
      [0, 0],
      [0, 0],
      [0.01, 0],
      [0.01, 0],
    ];
    expect(ZoneCreate.safeParse({ name: 'Z', points: doubled }).success).toBe(false);
  });

  it(`au plus ${ZONE_MAX_POINTS} sommets`, () => {
    const many = Array.from(
      { length: ZONE_MAX_POINTS + 1 },
      (_, i) => [Math.cos(i) * 0.01, Math.sin(i) * 0.01] as [number, number],
    );
    expect(ZoneCreate.safeParse({ name: 'Z', points: many }).success).toBe(false);
    expect(ZoneCreate.safeParse({ name: 'Z', points: many.slice(1) }).success).toBe(true);
  });

  it('coordonnées bornées ([longitude, latitude])', () => {
    const bad: [number, number][] = [...SQUARE.slice(0, 3), [200, 0]];
    expect(ZoneCreate.safeParse({ name: 'Z', points: bad }).success).toBe(false);
    const badLat: [number, number][] = [...SQUARE.slice(0, 3), [0, 95]];
    expect(ZoneCreate.safeParse({ name: 'Z', points: badLat }).success).toBe(false);
  });

  it('couleur de la palette (0 à 7) et opacité entre 0,1 et 0,8', () => {
    for (const color of [-1, 8, 1.5]) {
      expect(ZoneCreate.safeParse({ name: 'Z', points: SQUARE, color }).success).toBe(false);
    }
    for (const opacity of [0.05, 0.9]) {
      expect(ZoneCreate.safeParse({ name: 'Z', points: SQUARE, opacity }).success).toBe(false);
    }
    expect(
      ZoneCreate.safeParse({ name: 'Z', points: SQUARE, color: 7, opacity: 0.8 }).success,
    ).toBe(true);
  });

  it('description de 5000 caractères au plus', () => {
    const description = 'x'.repeat(5001);
    expect(ZoneCreate.safeParse({ name: 'Z', points: SQUARE, description }).success).toBe(false);
  });
});

describe('ZonePatch', () => {
  it('au moins un champ ; chaque champ validé comme à la création', () => {
    expect(ZonePatch.safeParse({}).success).toBe(false);
    expect(ZonePatch.parse({ name: ' Musées ' })).toEqual({ name: 'Musées' });
    expect(ZonePatch.safeParse({ points: SQUARE.slice(0, 2) }).success).toBe(false);
    expect(ZonePatch.safeParse({ opacity: 0.5, color: 3 }).success).toBe(true);
  });
});

describe('mesures d’une zone', () => {
  it('aire en mètres carrés, quel que soit le sens de parcours', () => {
    const area = zoneAreaM2(SQUARE);
    expect(area).toBeGreaterThan(1_230_000);
    expect(area).toBeLessThan(1_245_000);
    expect(zoneAreaM2([...SQUARE].reverse())).toBeCloseTo(area, 3);
  });

  it('périmètre en mètres, segment de fermeture compris', () => {
    const perimeter = zonePerimeterM(SQUARE);
    expect(perimeter).toBeGreaterThan(4_440);
    expect(perimeter).toBeLessThan(4_455);
  });

  it('moins de trois sommets : aire nulle', () => {
    expect(zoneAreaM2(SQUARE.slice(0, 2))).toBe(0);
  });
});
