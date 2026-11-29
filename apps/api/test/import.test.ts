import { MYMAPS_IMPORT_MAX } from '@mytrips/core';
import { describe, expect, it } from 'vitest';
import { jsonChunks } from '../src/routes/shared';
import { ALICE, BOB, addMember, addStep, call, createTrip } from './helpers';

type Snap = { trip: { version: number }; steps: any[]; days: { id: string }[] };

const PLACES = [
  { name: 'Astérix et Obélix', lat: 50.8464, lng: 4.3424 },
  { name: 'Boule et Bill', lat: 50.8376, lng: 4.3456, notes: 'http://example.test/boule.jpg' },
  { name: 'Gaston Lagaffe', lat: 50.8492, lng: 4.3537 },
];

function importIdeas(tripId: string, version: number, body: unknown, user = ALICE) {
  return call<Snap & { error?: string }>(user, 'POST', `/api/trips/${tripId}/steps/import`, body, {
    'if-match': String(version),
  });
}

const byPosition = (a: { position: string }, b: { position: string }) =>
  a.position < b.position ? -1 : a.position > b.position ? 1 : 0;

describe('POST /api/trips/:id/steps/import', () => {
  it('crée un nouveau dossier d’idées et y range les lieux, dans l’ordre du fichier', async () => {
    const t = await createTrip();
    const res = await importIdeas(t.trip.id, 1, {
      newGroup: { name: 'Parcours BD' },
      places: PLACES,
    });
    expect(res.status).toBe(201);
    expect(res.body.trip.version).toBe(2);
    const group = res.body.steps.find((s) => s.kind === 'group');
    expect(group).toMatchObject({ name: 'Parcours BD', dayId: null, parentId: null });
    const children = res.body.steps.filter((s) => s.parentId === group.id).sort(byPosition);
    expect(children.map((s) => s.name)).toEqual([
      'Astérix et Obélix',
      'Boule et Bill',
      'Gaston Lagaffe',
    ]);
    expect(children[0]).toMatchObject({
      kind: 'step',
      type: 'other',
      dayId: null,
      lat: 50.8464,
      lng: 4.3424,
      notes: '',
      timezone: 'Europe/Brussels',
      durationMin: 60,
    });
    expect(children[1].notes).toBe('http://example.test/boule.jpg');
  });

  it('range les lieux à la fin d’un dossier d’idées existant', async () => {
    const t = await createTrip();
    const snap: Snap = await addStep(t.trip.id, 1, { dayId: null, kind: 'group', name: 'BD' });
    const group = snap.steps[0];
    await addStep(t.trip.id, 2, {
      dayId: null,
      parentId: group.id,
      type: 'museum',
      name: 'Déjà là',
      lat: 50.85,
      lng: 4.35,
    });
    const res = await importIdeas(t.trip.id, 3, { parentId: group.id, places: PLACES.slice(0, 2) });
    expect(res.status).toBe(201);
    const names = res.body.steps
      .filter((s) => s.parentId === group.id)
      .sort(byPosition)
      .map((s) => s.name);
    expect(names).toEqual(['Déjà là', 'Astérix et Obélix', 'Boule et Bill']);
  });

  it('sans dossier : à la racine des idées, après les idées existantes', async () => {
    const t = await createTrip();
    await addStep(t.trip.id, 1, { dayId: null, type: 'museum', name: 'Avant', lat: 50, lng: 4 });
    const res = await importIdeas(t.trip.id, 2, { places: PLACES.slice(0, 1) });
    expect(res.status).toBe(201);
    const roots = res.body.steps.filter((s) => s.parentId === null).sort(byPosition);
    expect(roots.map((s) => s.name)).toEqual(['Avant', 'Astérix et Obélix']);
  });

  it('dans un jour : à la fin du jour, ou dans un nouveau dossier du jour', async () => {
    const t = await createTrip();
    const day = t.days[1].id;
    await addStep(t.trip.id, 1, { dayId: day, type: 'museum', name: 'Avant', lat: 50, lng: 4 });
    let res = await importIdeas(t.trip.id, 2, { dayId: day, places: PLACES.slice(0, 2) });
    expect(res.status).toBe(201);
    const roots = res.body.steps
      .filter((s) => s.dayId === day && s.parentId === null)
      .sort(byPosition);
    expect(roots.map((s) => s.name)).toEqual(['Avant', 'Astérix et Obélix', 'Boule et Bill']);
    expect(res.body.steps.filter((s) => s.dayId === null)).toHaveLength(0);

    res = await importIdeas(t.trip.id, 3, {
      dayId: day,
      newGroup: { name: 'BD' },
      places: PLACES.slice(2),
    });
    expect(res.status).toBe(201);
    const group = res.body.steps.find((s) => s.kind === 'group');
    expect(group).toMatchObject({ name: 'BD', dayId: day, parentId: null });
    const child = res.body.steps.find((s) => s.parentId === group.id);
    expect(child).toMatchObject({ name: 'Gaston Lagaffe', dayId: day });
    const ordered = res.body.steps
      .filter((s) => s.dayId === day && s.parentId === null)
      .sort(byPosition);
    expect(ordered.at(-1).id).toBe(group.id);
  });

  it('dans un dossier du jour ; refuse un dossier d’idées ou un jour inconnu (400)', async () => {
    const t = await createTrip();
    const day = t.days[0].id;
    let snap: Snap = await addStep(t.trip.id, 1, { dayId: day, kind: 'group', name: 'J1' });
    const dayGroup = snap.steps[0];
    let res = await importIdeas(t.trip.id, 2, {
      dayId: day,
      parentId: dayGroup.id,
      places: PLACES.slice(0, 1),
    });
    expect(res.status).toBe(201);
    expect(res.body.steps.find((s) => s.parentId === dayGroup.id)).toMatchObject({ dayId: day });

    snap = await addStep(t.trip.id, 3, { dayId: null, kind: 'group', name: 'Idées' });
    const ideaGroup = snap.steps.find((s) => s.name === 'Idées');
    res = await importIdeas(t.trip.id, 4, { dayId: day, parentId: ideaGroup.id, places: PLACES });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_parent');

    const other = await createTrip();
    res = await importIdeas(t.trip.id, 4, { dayId: other.days[0].id, places: PLACES });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_day');
  });

  it('refuse un dossier d’un jour, une étape, ou un dossier d’un autre voyage (400)', async () => {
    const t = await createTrip();
    let snap: Snap = await addStep(t.trip.id, 1, {
      dayId: t.days[0].id,
      kind: 'group',
      name: 'J1',
    });
    const dayGroup = snap.steps[0];
    snap = await addStep(t.trip.id, 2, {
      dayId: null,
      type: 'museum',
      name: 'Idée',
      lat: 50,
      lng: 4,
    });
    const idea = snap.steps.find((s) => s.name === 'Idée');
    const other = await createTrip();
    const otherSnap: Snap = await addStep(other.trip.id, 1, {
      dayId: null,
      kind: 'group',
      name: 'X',
    });

    for (const parentId of [dayGroup.id, idea.id, otherSnap.steps[0].id]) {
      const res = await importIdeas(t.trip.id, 3, { parentId, places: PLACES });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_parent');
    }
  });

  it('valide le corps : dossier existant et nouveau à la fois, liste vide ou trop longue (400)', async () => {
    const t = await createTrip();
    const snap: Snap = await addStep(t.trip.id, 1, { dayId: null, kind: 'group', name: 'BD' });
    const bad = [
      { parentId: snap.steps[0].id, newGroup: { name: 'X' }, places: PLACES },
      { places: [] },
      { places: Array.from({ length: MYMAPS_IMPORT_MAX + 1 }, () => PLACES[0]) },
      { places: [{ name: 'A', lat: 95, lng: 2 }] },
    ];
    for (const body of bad) expect((await importIdeas(t.trip.id, 2, body)).status).toBe(400);
  });

  it('exige If-Match (428), refuse une version périmée (409), sans rien écrire', async () => {
    const t = await createTrip();
    const path = `/api/trips/${t.trip.id}/steps/import`;
    expect((await call(ALICE, 'POST', path, { places: PLACES })).status).toBe(428);
    expect(
      (await importIdeas(t.trip.id, 7, { newGroup: { name: 'BD' }, places: PLACES })).status,
    ).toBe(409);
    const trip = await call<Snap>(ALICE, 'GET', `/api/trips/${t.trip.id}`);
    expect(trip.body.steps).toHaveLength(0);
  });

  it('lecture seule (403) et voyage d’un autre (404)', async () => {
    const t = await createTrip();
    await addMember(t.trip.id, BOB, 'viewer');
    expect((await importIdeas(t.trip.id, 1, { places: PLACES }, BOB)).status).toBe(403);
    const other = await createTrip(BOB);
    expect((await importIdeas(other.trip.id, 1, { places: PLACES })).status).toBe(404);
  });

  it(`importe ${MYMAPS_IMPORT_MAX} lieux en une seule écriture`, async () => {
    const t = await createTrip();
    const places = Array.from({ length: MYMAPS_IMPORT_MAX }, (_, i) => ({
      name: `Lieu ${i}`,
      lat: 50 + i / 1000,
      lng: 4 + i / 1000,
    }));
    const res = await importIdeas(t.trip.id, 1, { newGroup: { name: 'Beaucoup' }, places });
    expect(res.status).toBe(201);
    expect(res.body.trip.version).toBe(2);
    expect(res.body.steps).toHaveLength(MYMAPS_IMPORT_MAX + 1);
  });

  it('notes longues : au-delà de 2 Mo de données, l’import passe quand même (lots sous la limite D1)', async () => {
    const t = await createTrip();
    const places = Array.from({ length: MYMAPS_IMPORT_MAX }, (_, i) => ({
      name: `Lieu ${i}`,
      lat: 50,
      lng: 4,
      notes: 'é'.repeat(2000),
    }));
    const res = await importIdeas(t.trip.id, 1, { places });
    expect(res.status).toBe(201);
    expect(res.body.steps).toHaveLength(MYMAPS_IMPORT_MAX);
    expect(res.body.steps.every((s) => s.notes.length === 2000)).toBe(true);
  });
});

describe('POST /api/trips/:id/steps/import : taille du corps', () => {
  it('corps de plus de 4 Mo : refusé (413) avant toute analyse', async () => {
    const t = await createTrip();
    const res = await importIdeas(t.trip.id, 1, { places: [], pad: 'x'.repeat(4 * 1024 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.error).toBe('too_large');
  });
});

describe('jsonChunks', () => {
  it('découpe en tableaux JSON dont chacun reste sous la taille donnée (octets UTF-8), ordre gardé', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ i, s: 'é'.repeat(40) }));
    const chunks = jsonChunks(items, 300);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(new TextEncoder().encode(c).length).toBeLessThanOrEqual(300);
    expect(chunks.flatMap((c) => JSON.parse(c))).toEqual(items);
  });

  it('un seul lot quand tout tient ; un élément trop gros forme son propre lot', () => {
    expect(jsonChunks([{ a: 1 }, { a: 2 }], 1000)).toEqual(['[{"a":1},{"a":2}]']);
    expect(jsonChunks([{ s: 'x'.repeat(50) }, { a: 1 }], 20)).toHaveLength(2);
    expect(jsonChunks([], 100)).toEqual([]);
  });
});
