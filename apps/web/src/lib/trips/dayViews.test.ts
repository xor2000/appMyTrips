import type { ScheduledItem } from '@mytrips/core';
import { describe, expect, it } from 'vitest';
import { days, makeLeg, makeStep } from '#lib/test/fixtures.ts';
import { buildDayViews } from './dayViews';

const steps = [
  makeStep({ id: 'a', dayId: 'd1', position: 'a0', name: 'A' }),
  makeStep({ id: 'b', dayId: 'd1', position: 'a1', name: 'B' }),
  makeStep({ id: 'c', dayId: 'd2', position: 'a0', name: 'C' }),
  makeStep({ id: 'd', dayId: 'd2', position: 'a1', name: 'D' }),
  makeStep({ id: 'i', dayId: null, position: 'a0', name: 'Idée' }),
];

const time = (key: string, start: string): ScheduledItem => ({
  key,
  kind: 'step',
  start: { time: start, dayOffset: 0 },
  end: { time: start, dayOffset: 0 },
  timezone: 'Europe/Paris',
  freeBeforeMin: 0,
  issues: [],
});

describe('buildDayViews', () => {
  const leg = makeLeg({ id: 'l1', fromKey: 'c', toKey: 'd' });
  const views = buildDayViews(
    { days, steps, stays: [], legs: [leg] },
    new Map([
      ['d1', { items: [time('a', '08:00'), time('b', '10:00')] }],
      ['d2', { items: [time('c', '09:00')] }],
    ]),
  );

  it('un modèle par jour, dans l’ordre, avec ses étapes', () => {
    expect(views.map((v) => [v.day.id, v.index, v.items.map((i) => i.key)])).toEqual([
      ['d1', 0, ['a', 'b']],
      ['d2', 1, ['c', 'd']],
    ]);
  });

  it('paires de trajets de chaque jour, avec le trajet existant', () => {
    expect([...views[0]!.pairs.keys()]).toEqual(['a']);
    expect(views[0]!.pairs.get('a')?.leg).toBeNull();
    expect(views[1]!.pairs.get('c')?.leg?.id).toBe('l1');
  });

  it('numéros de carte propres à chaque jour (sans les idées)', () => {
    expect([...views[0]!.labels]).toEqual([
      ['a', '1'],
      ['b', '2'],
    ]);
    expect([...views[1]!.labels]).toEqual([
      ['c', '1'],
      ['d', '2'],
    ]);
  });

  it('alertes d’ouverture : fermé ce jour (avec un jour ouvert proposé), fermeture, rien sinon', () => {
    // d1 : vendredi 10/07/2026 ; d2 : samedi 11/07/2026.
    const withHours = [
      makeStep({ id: 'x', dayId: 'd1', position: 'a0', openingHours: 'Sa 10:00-18:00' }),
      makeStep({ id: 'y', dayId: 'd1', position: 'a1', openingHours: 'Fr 10:00-11:00' }),
      makeStep({ id: 'z', dayId: 'd1', position: 'a2', openingHours: 'Fr 08:00-20:00' }),
      makeStep({ id: 'w', dayId: 'd1', position: 'a3', openingHours: 'Mo 10:00-12:00' }),
      makeStep({ id: 'v', dayId: 'd1', position: 'a4', openingHours: 'sur rendez-vous' }),
    ];
    const span = (key: string, start: string, end: string): ScheduledItem => ({
      ...time(key, start),
      end: { time: end, dayOffset: 0 },
    });
    const [d1] = buildDayViews(
      { days, steps: withHours, stays: [], legs: [] },
      new Map([
        [
          'd1',
          {
            items: [
              span('x', '09:00', '10:00'),
              span('y', '10:00', '12:00'),
              span('z', '12:00', '13:00'),
              span('w', '13:00', '14:00'),
              span('v', '14:00', '15:00'),
            ],
          },
        ],
      ]),
    );
    expect(d1!.opening.get('x')).toEqual({
      status: { kind: 'closed_day' },
      moveTo: { dayId: 'd2', label: 'jour 2' },
    });
    expect(d1!.opening.get('y')).toEqual({
      status: { kind: 'closes_early', at: '11:00' },
      moveTo: null,
    });
    // Fermé ce jour et aucun autre jour du voyage ouvert : pas de proposition.
    expect(d1!.opening.get('w')).toEqual({ status: { kind: 'closed_day' }, moveTo: null });
    expect(d1!.opening.has('z')).toBe(false);
    expect(d1!.openingCounts).toEqual({ closed: 2, outside: 1 });
    expect(d1!.opening.has('v')).toBe(false);
  });

  it('horaires du jour par clé ; jour sans horaires : vide', () => {
    expect(views[0]!.times.get('b')?.start.time).toBe('10:00');
    expect(views[1]!.times.get('d')).toBeUndefined();
    const none = buildDayViews({ days, steps, stays: [], legs: [] }, new Map());
    expect(none[0]!.times.size).toBe(0);
  });
});
