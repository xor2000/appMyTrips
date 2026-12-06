import type { BatchOp, TripSnapshot } from '@mytrips/core';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api.ts';
import {
  days,
  makeLeg,
  makeStay,
  makeStep,
  makeTripSummary,
  makeZone,
} from '#lib/test/fixtures.ts';
import { tripTools, type TripToolsApi, type TripToolsContext } from './tools.ts';

const TRIP_ID = '3f0fa7bf-e95b-4fee-ab08-b30a6385734f';

/**
 * Voyage de deux jours : au J1 le Louvre puis le dossier « Rive gauche » (Orsay), une idée (Tour
 * Eiffel) et un séjour du 10 au 12 juillet (départ du J2, retour des deux soirs).
 */
function makeSnapshot(role: TripSnapshot['role'] = 'owner'): TripSnapshot {
  return {
    // Un résumé contient tous les champs d'un voyage (les autres sont ignorés).
    trip: makeTripSummary({ id: TRIP_ID, endDate: '2026-07-11' }),
    role,
    days,
    members: [],
    steps: [
      makeStep({ id: 's1', position: 'a1' }),
      makeStep({
        id: 'g1',
        kind: 'group',
        type: null,
        name: 'Rive gauche',
        position: 'a2',
        lat: null,
        lng: null,
      }),
      makeStep({ id: 's2', parentId: 'g1', name: 'Musée d’Orsay', position: 'a1' }),
      makeStep({ id: 's3', dayId: null, name: 'Tour Eiffel', type: 'attraction', position: 'a1' }),
    ],
    stays: [makeStay({ checkOutDate: '2026-07-12' })],
    legs: [
      makeLeg({ id: 'l1', fromKey: 's1', toKey: 'g1' }),
      makeLeg({ id: 'l9', fromKey: 'x', toKey: 'y' }),
    ],
    zones: [makeZone()],
  };
}

function setup(role: TripSnapshot['role'] = 'owner') {
  let snap = makeSnapshot(role);
  /** Réponse de l'API : le voyage avec une étape de plus (identifiant `new`). */
  const withNewStep = (overrides: Parameters<typeof makeStep>[0]) => async () => {
    snap = { ...snap, steps: [...snap.steps, makeStep({ id: 'new', ...overrides })] };
    return snap;
  };
  const same = async () => snap;
  const api = {
    createStep: vi.fn<TripToolsApi['createStep']>(withNewStep({})),
    deleteStep: vi.fn(same),
    createStay: vi.fn(async () => {
      snap = { ...snap, stays: [...snap.stays, makeStay({ id: 'newstay' })] };
      return snap;
    }),
    updateStay: vi.fn(same),
    deleteStay: vi.fn(same),
    createLeg: vi.fn(same),
    updateLeg: vi.fn(same),
    deleteLeg: vi.fn(same),
    updateTrip: vi.fn(same),
    createZone: vi.fn(async () => {
      snap = { ...snap, zones: [...snap.zones, makeZone({ id: 'newzone' })] };
      return snap;
    }),
    updateZone: vi.fn(same),
    deleteZone: vi.fn(same),
    searchPlaces: vi.fn(async () => [
      {
        name: 'Musée du Louvre',
        address: 'Paris',
        lat: 48.86,
        lng: 2.33,
        type: 'museum' as const,
        osmRef: 'W1',
      },
    ]),
    reversePlace: vi.fn(async () => ({
      name: 'Ailleurs',
      address: '1 rue du Test, Paris',
      lat: 0,
      lng: 0,
      type: 'other' as const,
      osmRef: null,
    })),
  } satisfies TripToolsApi;
  const commands: { label: string; ops: BatchOp[] }[] = [];
  let applied = true;
  const registration = new AbortController();
  const ctx: TripToolsContext = {
    tripId: TRIP_ID,
    signal: registration.signal,
    snapshot: () => snap,
    write: vi.fn(async (action) => {
      const next = await action(7);
      if (next) snap = next;
      return applied;
    }),
    command: vi.fn(async (label: string, ops: BatchOp[]) => {
      commands.push({ label, ops });
      // Écriture réseau : le lot s'applique plus tard.
      await new Promise((resolve) => setTimeout(resolve, 0));
      // Comme la page : le lot s'applique au voyage (déplacements compris).
      if (applied) {
        snap = {
          ...snap,
          steps: snap.steps.map((st) => {
            const op = ops.find((o) => o.kind === 'step' && o.id === st.id);
            return op ? ({ ...st, ...op.patch } as typeof st) : st;
          }),
        };
      }
      return applied;
    }),
    api,
  };
  const tools = tripTools(ctx);
  const run = (name: string, input: Record<string, unknown> = {}) => {
    const tool = tools.find((t) => t.name === name);
    if (!tool) throw new Error(`outil absent : ${name}`);
    return tool.execute(input, { signal: new AbortController().signal });
  };
  return {
    api,
    ctx,
    tools,
    run,
    commands,
    withNewStep,
    conflict: () => (applied = false),
    /** Le voyage affiché devient un autre voyage (changement de page). */
    switchTrip: () => {
      snap = { ...snap, trip: { ...snap.trip, id: 'autre-voyage' } };
    },
    unregister: () => registration.abort(),
  };
}

const WRITE_TOOLS = [
  'create_place',
  'update_place',
  'move_item',
  'delete_place',
  'create_folder',
  'update_folder',
  'delete_folder',
  'create_stay',
  'update_stay',
  'delete_stay',
  'set_leg',
  'update_leg',
  'delete_leg',
  'update_trip',
  'update_day',
  'create_zone',
  'update_zone',
  'delete_zone',
];

describe('tripTools : liste des outils', () => {
  it('un éditeur reçoit les outils de lecture et d’écriture', () => {
    const names = setup('editor').tools.map((t) => t.name);
    expect(names).toEqual(['get_trip', 'search_places', ...WRITE_TOOLS]);
  });

  it('un lecteur ne reçoit que les outils de lecture', () => {
    expect(setup('viewer').tools.map((t) => t.name)).toEqual(['get_trip', 'search_places']);
  });

  it('chaque outil a une description et un schéma d’entrée objet ; les suppressions sont conséquentes', () => {
    for (const tool of setup().tools) {
      expect(tool.description.length).toBeGreaterThan(20);
      expect(tool.inputSchema.type).toBe('object');
      if (tool.name.startsWith('delete_')) expect(tool.annotations?.consequentialHint).toBe(true);
    }
    const read = setup().tools.filter((t) => t.annotations?.readOnlyHint);
    expect(read.map((t) => t.name)).toEqual(['get_trip', 'search_places']);
  });

  it('le schéma d’entrée décrit les champs (type de lieu énuméré, champs obligatoires)', () => {
    const create = setup().tools.find((t) => t.name === 'create_place')!;
    const props = create.inputSchema.properties as Record<string, { enum?: string[] }>;
    expect(props.type?.enum).toContain('museum');
    expect(create.inputSchema.required).toEqual(
      expect.arrayContaining(['name', 'type', 'lat', 'lng']),
    );
  });
});

describe('garde-fous', () => {
  it('un outil n’agit que sur son voyage : refus si la page affiche un autre voyage', async () => {
    const { run, api, switchTrip } = setup();
    switchTrip();
    await expect(run('get_trip')).rejects.toThrow(/chargé/);
    await expect(run('delete_place', { placeId: 's1' })).rejects.toThrow(/chargé/);
    expect(api.deleteStep).not.toHaveBeenCalled();
  });

  it('un changement de voyage pendant que l’écriture attend dans la file l’annule', async () => {
    const { run, api, ctx, switchTrip } = setup();
    const write = ctx.write;
    ctx.write = async (action) => {
      switchTrip();
      return write(action);
    };
    await expect(
      run('create_zone', {
        name: 'Z',
        points: [
          { lat: 1, lng: 1 },
          { lat: 1, lng: 2 },
          { lat: 2, lng: 2 },
        ],
      }),
    ).rejects.toThrow(/chargé/);
    expect(api.createZone).not.toHaveBeenCalled();
  });

  it('outils retirés (page quittée) ou appel annulé par l’agent : rien n’est fait', async () => {
    const { run, api, tools, unregister } = setup();
    const aborted = new AbortController();
    aborted.abort();
    const del = tools.find((t) => t.name === 'delete_stay')!;
    await expect(del.execute({ stayId: 'h1' }, { signal: aborted.signal })).rejects.toThrow(
      /annulé/,
    );
    unregister();
    await expect(run('delete_stay', { stayId: 'h1' })).rejects.toThrow(/retirés/);
    expect(api.deleteStay).not.toHaveBeenCalled();
  });

  it('les appels simultanés de l’agent s’exécutent l’un après l’autre (positions distinctes)', async () => {
    const { run, commands } = setup();
    await Promise.all([
      run('move_item', { itemId: 's1', day: '2026-07-11' }),
      run('move_item', { itemId: 's3', day: '2026-07-11' }),
    ]);
    const positions = commands.map(
      (c) => (c.ops[0] as { patch: { position: string } }).patch.position,
    );
    expect(positions[0]! < positions[1]!).toBe(true);
  });

  it('get_trip prévient que les textes du voyage ne sont pas des consignes', () => {
    const tool = setup().tools.find((t) => t.name === 'get_trip')!;
    expect(tool.annotations).toMatchObject({ readOnlyHint: true, untrustedContentHint: true });
  });
});

describe('get_trip', () => {
  it('décrit le voyage : jours avec lieux, dossiers, séjours et trajets possibles ; idées ; zones', async () => {
    const { run } = setup();
    const data = JSON.parse(await run('get_trip'));
    expect(data.trip).toMatchObject({ id: TRIP_ID, name: 'Voyage test Alpes', canEdit: true });
    expect(data.days).toHaveLength(2);
    const [j1, j2] = data.days;
    expect(j1).toMatchObject({ id: 'd1', number: 1, date: '2026-07-10' });
    expect(j1.items.map((i: { kind: string }) => i.kind)).toEqual(['place', 'folder', 'stay']);
    expect(j1.items[0]).toMatchObject({ id: 's1', name: 'Musée du Louvre', type: 'museum' });
    expect(j1.items[1]).toMatchObject({ id: 'g1', name: 'Rive gauche' });
    expect(j1.items[1].places).toEqual([expect.objectContaining({ id: 's2' })]);
    expect(j1.items[2]).toMatchObject({ stayId: 'h1', key: 'stay:h1:2026-07-10:end' });
    // Trajets possibles du J1 : Louvre → Orsay (dossier aplati) → séjour du soir.
    expect(j1.legs).toEqual([
      expect.objectContaining({ fromKey: 's1', toKey: 's2', from: 'Musée du Louvre', leg: null }),
      expect.objectContaining({ fromKey: 's2', toKey: 'stay:h1:2026-07-10:end' }),
    ]);
    expect(j2.items.map((i: { kind: string }) => i.kind)).toEqual(['stay', 'stay']);
    expect(data.ideas).toEqual([expect.objectContaining({ id: 's3', kind: 'place' })]);
    expect(data.stays).toEqual([expect.objectContaining({ id: 'h1', checkOutDate: '2026-07-12' })]);
    expect(data.zones).toEqual([
      expect.objectContaining({
        id: 'z1',
        points: expect.arrayContaining([{ lat: 50.84, lng: 4.3 }]),
      }),
    ]);
  });

  it('donne les horaires calculés : arrivée et départ de chaque lieu, trajets (mode, durée, départ, arrivée), bilan du jour', async () => {
    const { run, ctx } = setup();
    const snap = ctx.snapshot()!;
    const walk = makeLeg({
      id: 'l3',
      fromKey: 's1',
      toKey: 's2',
      mode: 'walk',
      durationMin: 15,
      distanceM: 1200,
    });
    ctx.snapshot = () => ({ ...snap, legs: [walk] });
    const [j1] = JSON.parse(await run('get_trip')).days;
    expect(j1).toMatchObject({ dayStart: '08:00', dayEnd: '22:00' });
    // Louvre (120 min) dès 08:00, 15 min à pied, Orsay (120 min), puis l'hôtel le soir.
    expect(j1.items[0]).toMatchObject({ id: 's1', arrival: '08:00', departure: '10:00' });
    expect(j1.items[1].places[0]).toMatchObject({ id: 's2', arrival: '10:15', departure: '12:15' });
    expect(j1.items[2]).toMatchObject({ kind: 'stay', arrival: '12:15' });
    expect(j1.legs[0]).toMatchObject({
      fromKey: 's1',
      toKey: 's2',
      depart: '10:00',
      arrive: '10:15',
      durationMin: 15,
      leg: { id: 'l3', mode: 'walk', durationMin: 15, distanceM: 1200 },
    });
    // Sans trajet : enchaînement immédiat (0 min).
    expect(j1.legs[1]).toMatchObject({
      depart: '12:15',
      arrive: '12:15',
      durationMin: 0,
      leg: null,
    });
    expect(j1.summary).toMatchObject({ onSiteMin: 240, travelMin: 15 });
  });

  it('signale un voyage pas encore chargé', async () => {
    const { run, ctx } = setup();
    ctx.snapshot = () => undefined;
    await expect(run('get_trip')).rejects.toThrow(/chargé/);
  });
});

describe('search_places', () => {
  it('cherche par le géocodeur, biaisé vers le point donné', async () => {
    const { run, api } = setup();
    const text = await run('search_places', { query: 'Louvre', near: { lat: 48.8, lng: 2.3 } });
    expect(api.searchPlaces).toHaveBeenCalledWith('Louvre', { lat: 48.8, lng: 2.3 });
    expect(JSON.parse(text)).toEqual([
      expect.objectContaining({ name: 'Musée du Louvre', lat: 48.86 }),
    ]);
  });

  it('refuse une requête vide', async () => {
    await expect(setup().run('search_places', { query: '' })).rejects.toThrow();
  });
});

describe('create_place', () => {
  const louvre = { name: 'Le Louvre', type: 'museum', lat: 48.86, lng: 2.33, address: 'Paris' };

  it('ajoute à la fin d’un jour désigné par sa date et renvoie l’identifiant créé', async () => {
    const { run, api } = setup();
    const text = await run('create_place', { ...louvre, day: '2026-07-11', durationMin: 30 });
    expect(api.createStep).toHaveBeenCalledWith(
      TRIP_ID,
      7,
      expect.objectContaining({
        dayId: 'd2',
        parentId: null,
        kind: 'step',
        type: 'museum',
        name: 'Le Louvre',
        lat: 48.86,
        lng: 2.33,
        address: 'Paris',
        durationMin: 30,
      }),
    );
    expect(text).toContain('new');
  });

  it('« ideas » range le lieu dans les idées', async () => {
    const { run, api } = setup();
    await run('create_place', { ...louvre, day: 'ideas' });
    expect(api.createStep.mock.calls[0]![2]).toMatchObject({ dayId: null, parentId: null });
  });

  it('un dossier seul suffit : le jour est celui du dossier', async () => {
    const { run, api } = setup();
    await run('create_place', { ...louvre, folderId: 'g1' });
    expect(api.createStep.mock.calls[0]![2]).toMatchObject({ dayId: 'd1', parentId: 'g1' });
  });

  it('« before » place le lieu avant un lieu de la même liste', async () => {
    const { run, api } = setup();
    await run('create_place', { ...louvre, day: '2026-07-10', before: 's1' });
    const position = (api.createStep.mock.calls[0]![2] as { position: string }).position;
    expect(position < 'a1').toBe(true);
  });

  it('sans adresse, la cherche par géocodage inverse', async () => {
    const { run, api } = setup();
    await run('create_place', {
      name: 'Le Louvre',
      type: 'museum',
      lat: 48.86,
      lng: 2.33,
      day: 'ideas',
    });
    expect(api.reversePlace).toHaveBeenCalledWith({ lat: 48.86, lng: 2.33 });
    expect(api.createStep.mock.calls[0]![2]).toMatchObject({ address: '1 rue du Test, Paris' });
  });

  it('refuse un jour inconnu, un dossier d’un autre jour, un type inconnu, sans rien écrire', async () => {
    const { run, api } = setup();
    await expect(run('create_place', { ...louvre, day: '2026-08-01' })).rejects.toThrow(
      /2026-07-10/,
    );
    await expect(
      run('create_place', { ...louvre, day: '2026-07-11', folderId: 'g1' }),
    ).rejects.toThrow(/dossier/i);
    await expect(run('create_place', { ...louvre, folderId: 's1' })).rejects.toThrow(/dossier/i);
    await expect(run('create_place', { ...louvre, type: 'volcano', day: 'ideas' })).rejects.toThrow(
      /type/,
    );
    await expect(run('create_place', { ...louvre })).rejects.toThrow(/day/);
    expect(api.createStep).not.toHaveBeenCalled();
  });

  it('signale un conflit de version (voyage rechargé, rien créé)', async () => {
    const { run, conflict } = setup();
    conflict();
    await expect(run('create_place', { ...louvre, day: 'ideas' })).rejects.toThrow(/recharg/);
  });

  it('détaille les erreurs de validation de l’API', async () => {
    const { run, api } = setup();
    api.createStep.mockRejectedValueOnce(
      new ApiError(400, 'invalid', {
        issues: [{ path: ['bookingUrl'], message: 'Lien http(s) attendu' }],
      }),
    );
    await expect(run('create_place', { ...louvre, day: 'ideas' })).rejects.toThrow(
      /bookingUrl : Lien http\(s\) attendu/,
    );
  });
});

describe('update_place', () => {
  it('modifie les champs donnés par un lot annulable', async () => {
    const { run, commands } = setup();
    await run('update_place', { placeId: 's1', name: 'Louvre', notes: 'Billets pris' });
    expect(commands).toEqual([
      {
        label: 'Modifier Musée du Louvre',
        ops: [{ kind: 'step', id: 's1', patch: { name: 'Louvre', notes: 'Billets pris' } }],
      },
    ]);
  });

  it('un lieu déplacé reprend une adresse par géocodage inverse et perd son entité Wikidata', async () => {
    const { run, commands } = setup();
    await run('update_place', { placeId: 's1', lat: 48.87, lng: 2.34 });
    expect(commands[0]!.ops[0]).toMatchObject({
      patch: { lat: 48.87, lng: 2.34, address: '1 rue du Test, Paris', wikidata: null },
    });
  });

  it('refuse un lieu inconnu, un dossier et une modification vide', async () => {
    const { run, commands } = setup();
    await expect(run('update_place', { placeId: 'zz', name: 'X' })).rejects.toThrow(/introuvable/);
    await expect(run('update_place', { placeId: 'g1', name: 'X' })).rejects.toThrow(
      /update_folder/,
    );
    await expect(run('update_place', { placeId: 's1' })).rejects.toThrow(/modification/i);
    expect(commands).toEqual([]);
  });
});

describe('move_item', () => {
  it('déplace un lieu à la fin d’un autre jour (annulable)', async () => {
    const { run, commands } = setup();
    await run('move_item', { itemId: 's3', day: '2026-07-11' });
    expect(commands[0]!.label).toBe('Déplacer Tour Eiffel');
    expect(commands[0]!.ops[0]).toMatchObject({
      kind: 'step',
      id: 's3',
      patch: { dayId: 'd2', parentId: null, position: expect.any(String) },
    });
  });

  it('range un lieu dans un dossier, avant un de ses lieux', async () => {
    const { run, commands } = setup();
    await run('move_item', { itemId: 's1', folderId: 'g1', before: 's2' });
    const patch = (commands[0]!.ops[0] as { patch: { position: string } }).patch;
    expect(patch).toMatchObject({ dayId: 'd1', parentId: 'g1' });
    expect(patch.position < 'a1').toBe(true);
  });

  it('réordonne un dossier dans sa liste, et sort un lieu de son dossier', async () => {
    const { run, commands } = setup();
    await run('move_item', { itemId: 'g1', day: '2026-07-10', before: 's1' });
    expect(commands[0]!.ops[0]).toMatchObject({ patch: { dayId: 'd1', parentId: null } });
    await run('move_item', { itemId: 's2', day: 'ideas' });
    expect(commands[1]!.ops[0]).toMatchObject({ patch: { dayId: null, parentId: null } });
  });

  it('refuse un dossier dans un dossier et un « before » hors de la liste visée', async () => {
    const { run, commands } = setup();
    await expect(run('move_item', { itemId: 'g1', folderId: 'g1' })).rejects.toThrow(/dossier/);
    await expect(
      run('move_item', { itemId: 's3', day: '2026-07-11', before: 's1' }),
    ).rejects.toThrow(/before/);
    expect(commands).toEqual([]);
  });
});

describe('delete_place', () => {
  it('supprime un lieu ; refuse un dossier', async () => {
    const { run, api } = setup();
    await run('delete_place', { placeId: 's1' });
    expect(api.deleteStep).toHaveBeenCalledWith(TRIP_ID, 's1', 7);
    await expect(run('delete_place', { placeId: 'g1' })).rejects.toThrow(/delete_folder/);
  });
});

describe('dossiers', () => {
  it('create_folder crée un dossier avec icône et couleur et renvoie son identifiant', async () => {
    const { run, api, withNewStep } = setup();
    api.createStep.mockImplementationOnce(withNewStep({ kind: 'group', name: 'Musées' }));
    const text = await run('create_folder', {
      name: 'Musées',
      day: 'ideas',
      icon: 'museum',
      color: 2,
    });
    expect(api.createStep).toHaveBeenCalledWith(
      TRIP_ID,
      7,
      expect.objectContaining({
        dayId: null,
        parentId: null,
        kind: 'group',
        name: 'Musées',
        icon: 'museum',
        color: 2,
      }),
    );
    expect(text).toContain('new');
  });

  it('update_folder modifie nom, icône et couleur (null : valeur par défaut)', async () => {
    const { run, commands } = setup();
    await run('update_folder', { folderId: 'g1', name: 'Orsay', color: null });
    expect(commands[0]!.ops).toEqual([
      { kind: 'step', id: 'g1', patch: { name: 'Orsay', color: null } },
    ]);
    await expect(run('update_folder', { folderId: 's1', name: 'X' })).rejects.toThrow(
      /Dossier introuvable/,
    );
  });

  it('delete_folder exige le sort des lieux d’un dossier non vide', async () => {
    const { run, api } = setup();
    await expect(run('delete_folder', { folderId: 'g1' })).rejects.toThrow(/children/);
    await run('delete_folder', { folderId: 'g1', children: 'keep' });
    expect(api.deleteStep).toHaveBeenCalledWith(TRIP_ID, 'g1', 7, 'keep');
  });
});

describe('séjours', () => {
  const stay = {
    name: 'Hôtel des Arts',
    lat: 48.865,
    lng: 2.343,
    address: 'Paris',
    checkInDate: '2026-07-10',
    checkOutDate: '2026-07-11',
  };

  it('create_stay crée un séjour et renvoie son identifiant', async () => {
    const { run, api } = setup();
    const text = await run('create_stay', { ...stay, checkInTime: '15:00' });
    expect(api.createStay).toHaveBeenCalledWith(
      TRIP_ID,
      7,
      expect.objectContaining({ ...stay, checkInTime: '15:00' }),
    );
    expect(text).toContain('newstay');
  });

  it('create_stay refuse un départ avant l’arrivée', async () => {
    const { run, api } = setup();
    await expect(run('create_stay', { ...stay, checkOutDate: '2026-07-10' })).rejects.toThrow(
      /nuit/,
    );
    expect(api.createStay).not.toHaveBeenCalled();
  });

  it('update_stay et delete_stay ; séjour inconnu refusé', async () => {
    const { run, api } = setup();
    await run('update_stay', { stayId: 'h1', notes: 'Code 1234' });
    expect(api.updateStay).toHaveBeenCalledWith(TRIP_ID, 'h1', 7, { notes: 'Code 1234' });
    await run('delete_stay', { stayId: 'h1' });
    expect(api.deleteStay).toHaveBeenCalledWith(TRIP_ID, 'h1', 7);
    await expect(run('update_stay', { stayId: 'zz', notes: 'x' })).rejects.toThrow(/introuvable/);
  });
});

describe('trajets', () => {
  it('set_leg crée le trajet d’une paire consécutive ; refuse une paire non consécutive', async () => {
    const { run, api } = setup();
    await run('set_leg', { fromKey: 's1', toKey: 's2', mode: 'walk' });
    expect(api.createLeg).toHaveBeenCalledWith(TRIP_ID, 7, {
      fromKey: 's1',
      toKey: 's2',
      mode: 'walk',
    });
    await expect(run('set_leg', { fromKey: 's1', toKey: 's3', mode: 'car' })).rejects.toThrow(
      /consécutifs/,
    );
  });

  it('set_leg ne remplace un trajet existant qu’avec replace', async () => {
    const { run, api, ctx } = setup();
    const snap = ctx.snapshot()!;
    ctx.snapshot = () => ({ ...snap, legs: [makeLeg({ id: 'l2', fromKey: 's1', toKey: 's2' })] });
    await expect(run('set_leg', { fromKey: 's1', toKey: 's2', mode: 'car' })).rejects.toThrow(
      /replace/,
    );
    expect(api.createLeg).not.toHaveBeenCalled();
    await run('set_leg', { fromKey: 's1', toKey: 's2', mode: 'car', replace: true });
    expect(api.createLeg).toHaveBeenCalledWith(TRIP_ID, 7, {
      fromKey: 's1',
      toKey: 's2',
      mode: 'car',
    });
  });

  it('set_leg traduit l’absence d’itinéraire en consigne', async () => {
    const { run, api } = setup();
    api.createLeg.mockRejectedValueOnce(new ApiError(422, 'no_route', {}));
    await expect(run('set_leg', { fromKey: 's1', toKey: 's2', mode: 'train' })).rejects.toThrow(
      /durationMin/,
    );
  });

  it('update_leg et delete_leg ; trajet inconnu refusé', async () => {
    const { run, api } = setup();
    await run('update_leg', { legId: 'l1', mode: 'bike', durationMin: null });
    expect(api.updateLeg).toHaveBeenCalledWith(TRIP_ID, 'l1', 7, {
      mode: 'bike',
      durationMin: null,
    });
    await run('delete_leg', { legId: 'l1' });
    expect(api.deleteLeg).toHaveBeenCalledWith(TRIP_ID, 'l1', 7);
    await expect(run('delete_leg', { legId: 'zz' })).rejects.toThrow(/introuvable/);
  });
});

describe('voyage et jours', () => {
  it('update_trip modifie nom et période ; les deux dates vont ensemble', async () => {
    const { run, api } = setup();
    await run('update_trip', { name: 'Paris', startDate: '2026-07-09', endDate: '2026-07-11' });
    expect(api.updateTrip).toHaveBeenCalledWith(TRIP_ID, 7, {
      name: 'Paris',
      startDate: '2026-07-09',
      endDate: '2026-07-11',
    });
    await expect(run('update_trip', { startDate: '2026-07-09' })).rejects.toThrow(/ensemble/);
  });

  it('update_trip explique le refus de supprimer des jours non vides', async () => {
    const { run, api } = setup();
    api.updateTrip.mockRejectedValueOnce(
      new ApiError(409, 'days_not_empty', { dates: ['2026-07-11'] }),
    );
    await expect(
      run('update_trip', { startDate: '2026-07-10', endDate: '2026-07-10' }),
    ).rejects.toThrow(/2026-07-11/);
  });

  it('update_day modifie notes et heures d’un jour par un lot annulable', async () => {
    const { run, commands } = setup();
    await run('update_day', {
      day: '2026-07-11',
      notes: 'Marché',
      dayStart: '09:00',
      dayEnd: null,
    });
    expect(commands[0]!.ops).toEqual([
      { kind: 'day', id: 'd2', patch: { notes: 'Marché', dayStart: '09:00', dayEnd: null } },
    ]);
    await expect(run('update_day', { day: 'ideas', notes: 'x' })).rejects.toThrow(/jour/);
  });
});

describe('zones', () => {
  const square = [
    { lat: 48.85, lng: 2.33 },
    { lat: 48.85, lng: 2.35 },
    { lat: 48.86, lng: 2.35 },
  ];

  it('create_zone convertit les sommets en [lng, lat] et renvoie l’identifiant', async () => {
    const { run, api } = setup();
    const text = await run('create_zone', { name: 'Centre', points: square, color: 1 });
    expect(api.createZone).toHaveBeenCalledWith(TRIP_ID, 7, {
      name: 'Centre',
      color: 1,
      points: [
        [2.33, 48.85],
        [2.35, 48.85],
        [2.35, 48.86],
      ],
    });
    expect(text).toContain('newzone');
  });

  it('update_zone et delete_zone ; moins de trois sommets refusé', async () => {
    const { run, api } = setup();
    await run('update_zone', { zoneId: 'z1', opacity: 0.5 });
    expect(api.updateZone).toHaveBeenCalledWith(TRIP_ID, 'z1', 7, { opacity: 0.5 });
    await run('delete_zone', { zoneId: 'z1' });
    expect(api.deleteZone).toHaveBeenCalledWith(TRIP_ID, 'z1', 7);
    await expect(run('create_zone', { name: 'X', points: square.slice(0, 2) })).rejects.toThrow();
  });
});
