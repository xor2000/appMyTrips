import {
  IsoDate,
  LEG_COLOR_COUNT,
  LegModeSchema,
  StepTypeSchema,
  TimeOfDay,
  ZONE_MAX_POINTS,
  ZONE_OPACITY_MAX,
  ZONE_OPACITY_MIN,
  dayRoute,
  dayTimeline,
  legPairKey,
  requiredLegs,
  resolveDayBounds,
  scheduleDay,
  sortByPosition,
  type BatchOp,
  type Leg,
  type LocalTime,
  type ScheduledItem,
  type ScheduleIssue,
  type Step,
  type TimelineItem,
  type TripSnapshot,
} from '@mytrips/core';
import { z } from 'zod';
import {
  ApiError,
  createLeg,
  createStay,
  createStep,
  createZone,
  deleteLeg,
  deleteStay,
  deleteStep,
  deleteZone,
  reversePlace,
  searchPlaces,
  updateLeg,
  updateStay,
  updateTrip,
  updateZone,
} from '#lib/api.ts';
import { createSerialQueue } from '#lib/serial.ts';
import { positionAt } from '#lib/steps/moves.ts';
import type { WebMcpAnnotations, WebMcpTool } from './modelContext.ts';

/** Appels à l'API utilisés par les outils (remplaçables en test). */
export interface TripToolsApi {
  createStep: typeof createStep;
  deleteStep: typeof deleteStep;
  createStay: typeof createStay;
  updateStay: typeof updateStay;
  deleteStay: typeof deleteStay;
  createLeg: typeof createLeg;
  updateLeg: typeof updateLeg;
  deleteLeg: typeof deleteLeg;
  updateTrip: typeof updateTrip;
  createZone: typeof createZone;
  updateZone: typeof updateZone;
  deleteZone: typeof deleteZone;
  searchPlaces: typeof searchPlaces;
  reversePlace: typeof reversePlace;
}

export const defaultTripToolsApi: TripToolsApi = {
  createStep,
  deleteStep,
  createStay,
  updateStay,
  deleteStay,
  createLeg,
  updateLeg,
  deleteLeg,
  updateTrip,
  createZone,
  updateZone,
  deleteZone,
  searchPlaces,
  reversePlace,
};

/** Ce que la page voyage fournit aux outils. */
export interface TripToolsContext {
  /** Voyage des outils : ils refusent d'agir si la page en affiche un autre. */
  tripId: string;
  /** Signal d'enregistrement : annulé (page quittée), les outils refusent d'agir. */
  signal?: AbortSignal;
  /** Voyage affiché, à jour après chaque écriture. */
  snapshot(): TripSnapshot | undefined;
  /**
   * Écriture dans la file de la page (`apply`) avec la version du voyage au moment où elle part ;
   * false si un conflit de version a fait recharger le voyage sans rien enregistrer.
   */
  write(action: (version: number) => Promise<TripSnapshot | void>): Promise<boolean>;
  /** Lot annulable par Ctrl+Z (`runCommand`) ; false sur conflit de version. */
  command(label: string, ops: BatchOp[]): Promise<boolean>;
  api: TripToolsApi;
}

const CONFLICT =
  'Le voyage a été modifié entre-temps (autre onglet ou autre personne) : il vient d’être ' +
  'rechargé et rien n’a été enregistré. Relire le voyage avec get_trip, puis réessayer.';

// ——— Schémas des paramètres ———

const Id = z.string().min(1).max(120);
const Name = z.string().trim().min(1).max(200);
const Lat = z.number().min(-90).max(90).describe('Latitude (WGS 84)');
const Lng = z.number().min(-180).max(180).describe('Longitude (WGS 84)');
const Duration = z
  .number()
  .int()
  .min(0)
  .max(24 * 60);
const Url = z
  .string()
  .max(2000)
  .regex(/^https?:\/\/[^\s/?#]+\S*$/i, 'Lien http(s) attendu');
const FolderColor = z
  .number()
  .int()
  .min(0)
  .max(LEG_COLOR_COUNT - 1)
  .describe(`Couleur : rang 0 à ${LEG_COLOR_COUNT - 1} dans la palette`);
const DayRef = z
  .string()
  .min(1)
  .describe('Jour : sa date AAAA-MM-JJ (voir get_trip), ou "ideas" pour la liste d’idées');
const FolderRef = Id.describe(
  'Identifiant d’un dossier (voir get_trip) : le lieu y est rangé ; le jour est alors celui du dossier',
);
const Before = Id.describe(
  'Identifiant d’un élément de la liste visée : placer juste avant lui (absent : à la fin)',
);
const Point = z.object({ lat: Lat, lng: Lng });

const placeFields = {
  name: Name.describe('Nom du lieu'),
  type: StepTypeSchema.describe('Catégorie du lieu'),
  lat: Lat,
  lng: Lng,
  address: z.string().max(500),
  durationMin: Duration.describe('Durée sur place en minutes (défaut : selon la catégorie)'),
  fixedStart: TimeOfDay.describe('Heure fixe d’arrivée HH:mm (rendez-vous, réservation)'),
  notes: z.string().max(5000),
  bookingRef: z.string().max(200).describe('Référence de réservation'),
  bookingUrl: Url.describe('Lien de réservation ou site web'),
  openingHours: z.string().max(500).describe('Horaires d’ouverture (format OSM opening_hours)'),
};

const stayFields = {
  name: Name.describe('Nom de l’hébergement'),
  lat: Lat,
  lng: Lng,
  address: z.string().max(500),
  checkInDate: IsoDate.describe('Date d’arrivée AAAA-MM-JJ (première nuit)'),
  checkInTime: TimeOfDay.describe('Heure d’arrivée HH:mm (défaut 17:00)'),
  checkOutDate: IsoDate.describe('Date de départ AAAA-MM-JJ (lendemain de la dernière nuit)'),
  checkOutTime: TimeOfDay.describe('Heure de départ HH:mm (défaut 10:00)'),
  bookingRef: z.string().max(200),
  notes: z.string().max(5000),
};

const zoneFields = {
  name: Name.describe('Titre de la zone'),
  description: z.string().max(5000),
  color: FolderColor,
  opacity: z
    .number()
    .min(ZONE_OPACITY_MIN)
    .max(ZONE_OPACITY_MAX)
    .describe('Opacité du remplissage'),
  points: z
    .array(Point)
    .min(3)
    .max(ZONE_MAX_POINTS)
    .describe('Sommets du polygone, dans l’ordre, sans répéter le premier'),
};

const stayDatesOk = (v: { checkInDate?: string; checkOutDate?: string }) =>
  v.checkInDate === undefined || v.checkOutDate === undefined || v.checkOutDate > v.checkInDate;
const stayDatesMessage = { message: 'Au moins une nuit : départ après l’arrivée' };

// ——— Outils génériques ———

function issuesText(issues: readonly { path?: readonly PropertyKey[]; message: string }[]) {
  return issues
    .map((i) => (i.path && i.path.length > 0 ? `${i.path.join('.')} : ${i.message}` : i.message))
    .join(' ; ');
}

/** Erreur rapportée à l'agent : message en français, détails de validation de l'API compris. */
function toolError(e: unknown): Error {
  if (e instanceof ApiError) {
    const issues = e.body.issues;
    if (e.code === 'invalid' && Array.isArray(issues)) {
      return new Error(
        `${e.message} ${issuesText(issues as { path: string[]; message: string }[])}`,
      );
    }
    if (e.code === 'days_not_empty') {
      const dates = Array.isArray(e.body.dates) ? e.body.dates.join(', ') : '';
      return new Error(
        `Des jours à retirer contiennent des lieux ou des notes : ${dates}. Déplacer d’abord leurs ` +
          'lieux (move_item) ou les supprimer.',
      );
    }
    if (e.code === 'no_route') {
      return new Error(
        'Aucun itinéraire trouvé pour ce mode : préciser durationMin (et distanceM) pour un trajet ' +
          'saisi à la main.',
      );
    }
  }
  return e instanceof Error ? e : new Error(String(e));
}

function defineTool<S extends z.ZodType>(spec: {
  name: string;
  description: string;
  input: S;
  annotations?: WebMcpAnnotations;
  run: (input: z.output<S>) => Promise<string>;
}): WebMcpTool {
  const inputSchema: Record<string, unknown> = z.toJSONSchema(spec.input, { io: 'input' });
  delete inputSchema.$schema;
  return {
    name: spec.name,
    description: spec.description,
    inputSchema,
    ...(spec.annotations ? { annotations: spec.annotations } : {}),
    async execute(raw) {
      // Le navigateur ne valide pas les paramètres : validés ici, avant tout appel.
      const parsed = spec.input.safeParse(raw ?? {});
      if (!parsed.success) throw new Error(issuesText(parsed.error.issues));
      try {
        return await spec.run(parsed.data);
      } catch (e) {
        throw toolError(e);
      }
    },
  };
}

/** Garde les seules clés définies (paramètres facultatifs absents : non envoyés). */
function defined<T extends object>(values: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).filter(([, v]) => v !== undefined),
  ) as Partial<T>;
}

/** Retire les valeurs vides (null, chaîne vide) pour alléger la description du voyage. */
function compact<T extends object>(values: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).filter(([, v]) => v !== null && v !== '' && v !== undefined),
  ) as Partial<T>;
}

const noChange = () => new Error('Aucune modification demandée.');

// ——— Outils du voyage ———

/** Liste visée par un ajout ou un déplacement : jour (null : idées) et dossier éventuel. */
interface Target {
  dayId: string | null;
  parentId: string | null;
}

export function tripTools(ctx: TripToolsContext): WebMcpTool[] {
  // Relu à chaque accès, y compris au départ d'une écriture en file : un outil n'écrit jamais
  // dans un autre voyage que le sien (changement de voyage pendant l'appel).
  const snap = (): TripSnapshot => {
    if (ctx.signal?.aborted) throw new Error('Outils retirés : la page du voyage a été quittée.');
    const s = ctx.snapshot();
    if (!s || s.trip.id !== ctx.tripId) {
      throw new Error('Le voyage n’est pas encore chargé (ou la page affiche un autre voyage).');
    }
    return s;
  };
  const tripId = () => snap().trip.id;

  async function write(action: (version: number) => Promise<TripSnapshot | void>) {
    if (!(await ctx.write(action))) throw new Error(CONFLICT);
  }
  async function command(label: string, ops: BatchOp[]) {
    if (!(await ctx.command(label, ops))) throw new Error(CONFLICT);
  }

  /** Écrit, puis renvoie les éléments apparus (identifiants des créations). */
  async function writeAndFind<T extends { id: string }>(
    list: (s: TripSnapshot) => readonly T[],
    action: (version: number) => Promise<TripSnapshot | void>,
  ): Promise<T | undefined> {
    let known = new Set<string>();
    await write((version) => {
      // Lu au départ de l'écriture : les écritures précédentes de la file sont faites.
      known = new Set(list(snap()).map((x) => x.id));
      return action(version);
    });
    return list(snap()).find((x) => !known.has(x.id));
  }

  function resolveDay(day: string): string | null {
    if (day === 'ideas') return null;
    const found = snap().days.find((d) => d.date === day || d.id === day);
    if (!found) {
      const dates = snap()
        .days.map((d) => d.date)
        .join(', ');
      throw new Error(`Jour inconnu : ${day}. Jours du voyage : ${dates} ; ou "ideas".`);
    }
    return found.id;
  }

  function findItem(id: string): Step {
    const step = snap().steps.find((s) => s.id === id);
    if (!step) throw new Error(`Lieu ou dossier introuvable : ${id}.`);
    return step;
  }
  function findPlace(id: string, folderTool: string): Step {
    const step = snap().steps.find((s) => s.id === id);
    if (!step) throw new Error(`Lieu introuvable : ${id}.`);
    if (step.kind === 'group') throw new Error(`C’est un dossier : utiliser ${folderTool}.`);
    return step;
  }
  function findFolder(id: string): Step {
    const step = snap().steps.find((s) => s.id === id);
    if (!step || step.kind !== 'group') throw new Error(`Dossier introuvable : ${id}.`);
    return step;
  }
  function find<T extends { id: string }>(list: readonly T[], id: string, label: string): T {
    const item = list.find((x) => x.id === id);
    if (!item) throw new Error(`${label} introuvable : ${id}.`);
    return item;
  }

  function resolveTarget(day: string | undefined, folderId: string | undefined): Target {
    const dayId = day === undefined ? undefined : resolveDay(day);
    if (folderId !== undefined) {
      const folder = findFolder(folderId);
      if (dayId !== undefined && dayId !== folder.dayId) {
        throw new Error(`Le dossier « ${folder.name} » n’appartient pas à ce jour.`);
      }
      return { dayId: folder.dayId, parentId: folder.id };
    }
    if (dayId === undefined) {
      throw new Error('Préciser day (date du jour ou "ideas") ou folderId.');
    }
    return { dayId, parentId: null };
  }

  /** Position dans la liste visée : avant `before`, sinon à la fin. */
  function positionIn(target: Target, movedId: string, before: string | undefined): string {
    const siblings = snap().steps.filter(
      (s) => s.dayId === target.dayId && s.parentId === target.parentId,
    );
    if (before === undefined) return positionAt(siblings, siblings.length, movedId);
    const index = sortByPosition(siblings.filter((s) => s.id !== movedId)).findIndex(
      (s) => s.id === before,
    );
    if (index < 0) throw new Error(`before : « ${before} » n’est pas dans la liste visée.`);
    return positionAt(siblings, index, movedId);
  }

  function describeTarget(target: Target): string {
    if (target.parentId) return `le dossier « ${findItem(target.parentId).name} »`;
    if (target.dayId === null) return 'les idées';
    const index = snap().days.findIndex((d) => d.id === target.dayId);
    return `J${index + 1} (${snap().days[index]?.date})`;
  }

  /** Adresse du point (lieu le plus proche), ou null si le géocodeur ne répond pas. */
  async function addressAt(point: { lat: number; lng: number }): Promise<string | null> {
    return (await ctx.api.reversePlace(point).catch(() => null))?.address ?? null;
  }

  /** Paires consécutives de tous les jours, possibles pour un trajet. */
  function legSlots() {
    const s = snap();
    return s.days.flatMap((day) =>
      requiredLegs(timelineOf(s, day)).map((r) => ({ ...r, date: day.date })),
    );
  }

  const read: WebMcpTool[] = [
    defineTool({
      name: 'get_trip',
      description:
        'Décrit le voyage ouvert : période ; jours (date, numéro, heures, lieux et dossiers dans ' +
        'l’ordre, hébergements du matin et du soir, avec l’heure d’arrivée et de départ calculée de ' +
        'chacun ; trajets entre lieux consécutifs avec leur mode, distance, durée, heure de départ ' +
        'et d’arrivée ; bilan du jour : temps sur place, en trajet, libre, dépassement, conflits) ; ' +
        'liste d’idées ; séjours ; zones. Donne les identifiants à passer aux autres outils. ' +
        'À appeler avant toute modification. Durées en minutes, distances en mètres.',
      input: z.object({}),
      // Noms, notes et adresses viennent des membres du voyage et d'OpenStreetMap.
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      run: async () => JSON.stringify(describeTrip(snap())),
    }),
    defineTool({
      name: 'search_places',
      description:
        'Cherche des lieux par nom ou adresse (géocodeur OpenStreetMap) et renvoie nom, adresse, ' +
        'coordonnées et catégorie devinée, à utiliser pour create_place ou create_stay.',
      input: z.object({
        query: z.string().trim().min(1).max(200).describe('Nom ou adresse'),
        near: Point.optional().describe(
          'Point vers lequel orienter la recherche (défaut : centre des lieux du voyage)',
        ),
      }),
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      run: async ({ query, near }) => {
        const places = await ctx.api.searchPlaces(query, near ?? tripCenter(snap()));
        return JSON.stringify(places.map((p) => compact(p)));
      },
    }),
  ];

  // Les appels de l'agent passent un par un : chacun valide et calcule ses positions sur l'état
  // laissé par le précédent (deux appels simultanés recevraient sinon la même position).
  const queue = createSerialQueue();
  const serialized = (tools: WebMcpTool[]): WebMcpTool[] =>
    tools.map((tool) => ({
      ...tool,
      execute: (input, options) =>
        queue(async () => {
          if (options?.signal?.aborted) throw new Error('Appel annulé.');
          return tool.execute(input, options);
        }),
    }));

  const role = ctx.snapshot()?.role;
  if (role !== 'owner' && role !== 'editor') return serialized(read);

  const write_: WebMcpTool[] = [
    defineTool({
      name: 'create_place',
      description:
        'Ajoute un lieu (étape) au voyage : dans un jour, dans la liste d’idées ou dans un ' +
        'dossier, à la fin ou avant un élément donné. Renvoie l’identifiant du lieu créé.',
      input: z.object({
        ...placeFields,
        address: placeFields.address
          .optional()
          .describe('Adresse (absente : cherchée d’après les coordonnées)'),
        durationMin: placeFields.durationMin.optional(),
        fixedStart: placeFields.fixedStart.optional(),
        notes: placeFields.notes.optional(),
        bookingRef: placeFields.bookingRef.optional(),
        bookingUrl: placeFields.bookingUrl.optional(),
        openingHours: placeFields.openingHours.optional(),
        day: DayRef.optional(),
        folderId: FolderRef.optional(),
        before: Before.optional(),
      }),
      run: async ({ day, folderId, before, address, ...fields }) => {
        const target = resolveTarget(day, folderId);
        const position = before === undefined ? undefined : positionIn(target, '', before);
        const place = {
          ...target,
          kind: 'step' as const,
          ...defined(fields),
          name: fields.name,
          type: fields.type,
          lat: fields.lat,
          lng: fields.lng,
          address: address ?? (await addressAt({ lat: fields.lat, lng: fields.lng })),
          ...defined({ position }),
        };
        const created = await writeAndFind(
          (s) => s.steps,
          (v) => ctx.api.createStep(tripId(), v, place),
        );
        return `Lieu « ${fields.name} » ajouté dans ${describeTarget(target)}${created ? ` (id : ${created.id})` : ''}.`;
      },
    }),
    defineTool({
      name: 'update_place',
      description:
        'Modifie un lieu existant : nom, catégorie, position, adresse, durée, heure fixe, notes, ' +
        'réservation, horaires. Seuls les champs donnés changent ; null efface une valeur ' +
        'facultative. Annulable par Ctrl+Z dans la page. Pour le changer de jour ou de dossier : ' +
        'move_item.',
      input: z
        .object({
          placeId: Id.describe('Identifiant du lieu (voir get_trip)'),
          name: placeFields.name.optional(),
          type: placeFields.type.optional(),
          lat: Lat.optional(),
          lng: Lng.optional(),
          address: placeFields.address.nullable().optional(),
          durationMin: placeFields.durationMin.optional(),
          fixedStart: placeFields.fixedStart.nullable().optional(),
          notes: placeFields.notes.optional(),
          bookingRef: placeFields.bookingRef.nullable().optional(),
          bookingUrl: placeFields.bookingUrl.nullable().optional(),
          openingHours: placeFields.openingHours.nullable().optional(),
        })
        .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
          message: 'Latitude et longitude se modifient ensemble',
          path: ['lng'],
        }),
      run: async ({ placeId, ...fields }) => {
        const step = findPlace(placeId, 'update_folder');
        const patch = defined(fields);
        if (Object.keys(patch).length === 0) throw noChange();
        if (patch.lat !== undefined && patch.lng !== undefined) {
          // Lieu déplacé : l'adresse suit le point, ce n'est plus l'entité Wikidata d'origine.
          if (patch.address === undefined) {
            patch.address = await addressAt({ lat: patch.lat, lng: patch.lng });
          }
          Object.assign(patch, { wikidata: null });
        }
        await command(`Modifier ${step.name}`, [{ kind: 'step', id: step.id, patch }]);
        return `Lieu « ${patch.name ?? step.name} » modifié.`;
      },
    }),
    defineTool({
      name: 'move_item',
      description:
        'Déplace un lieu ou un dossier (avec ses lieux) : vers un autre jour, la liste d’idées ' +
        'ou un dossier (lieu seulement), ou le réordonne dans sa liste (before : placer avant cet ' +
        'élément ; absent : à la fin). Annulable par Ctrl+Z dans la page.',
      input: z.object({
        itemId: Id.describe('Identifiant du lieu ou du dossier à déplacer'),
        day: DayRef.optional(),
        folderId: FolderRef.optional(),
        before: Before.optional(),
      }),
      run: async ({ itemId, day, folderId, before }) => {
        const item = findItem(itemId);
        if (item.kind === 'group' && folderId !== undefined) {
          throw new Error('Un dossier ne peut pas être rangé dans un dossier.');
        }
        const target = resolveTarget(day, folderId);
        const position = positionIn(target, item.id, before);
        await command(`Déplacer ${item.name}`, [
          { kind: 'step', id: item.id, patch: { ...target, position } },
        ]);
        return `« ${item.name} » déplacé dans ${describeTarget(target)}.`;
      },
    }),
    defineTool({
      name: 'delete_place',
      description: 'Supprime définitivement un lieu du voyage (et ses trajets). Pas d’annulation.',
      input: z.object({ placeId: Id.describe('Identifiant du lieu') }),
      annotations: { consequentialHint: true },
      run: async ({ placeId }) => {
        const step = findPlace(placeId, 'delete_folder');
        await write((v) => ctx.api.deleteStep(tripId(), step.id, v));
        return `Lieu « ${step.name} » supprimé.`;
      },
    }),
    defineTool({
      name: 'create_folder',
      description:
        'Crée un dossier pour regrouper des lieux, dans un jour ou dans la liste d’idées. ' +
        'Renvoie son identifiant ; y ranger ensuite des lieux avec create_place ou move_item ' +
        '(folderId).',
      input: z.object({
        name: Name.describe('Nom du dossier'),
        day: DayRef,
        before: Before.optional(),
        icon: StepTypeSchema.optional().describe('Icône : catégorie de lieu (défaut : dossier)'),
        color: FolderColor.optional(),
      }),
      run: async ({ name, day, before, icon, color }) => {
        const target: Target = { dayId: resolveDay(day), parentId: null };
        const position = before === undefined ? undefined : positionIn(target, '', before);
        const created = await writeAndFind(
          (s) => s.steps,
          (v) =>
            ctx.api.createStep(tripId(), v, {
              ...target,
              kind: 'group',
              name,
              ...defined({ icon, color, position }),
            }),
        );
        return `Dossier « ${name} » créé dans ${describeTarget(target)}${created ? ` (id : ${created.id})` : ''}.`;
      },
    }),
    defineTool({
      name: 'update_folder',
      description:
        'Modifie un dossier : nom, icône, couleur (null : valeur par défaut). Annulable par ' +
        'Ctrl+Z dans la page. Pour le déplacer : move_item.',
      input: z.object({
        folderId: Id.describe('Identifiant du dossier'),
        name: Name.optional(),
        icon: StepTypeSchema.nullable().optional(),
        color: FolderColor.nullable().optional(),
      }),
      run: async ({ folderId, ...fields }) => {
        const folder = findFolder(folderId);
        const patch = defined(fields);
        if (Object.keys(patch).length === 0) throw noChange();
        await command(`Modifier ${folder.name}`, [{ kind: 'step', id: folder.id, patch }]);
        return `Dossier « ${patch.name ?? folder.name} » modifié.`;
      },
    }),
    defineTool({
      name: 'delete_folder',
      description:
        'Supprime un dossier. S’il contient des lieux, children dit ce qu’ils deviennent : ' +
        '"keep" les garde (sortis du dossier, dans la même liste), "delete" les supprime. ' +
        'Pas d’annulation.',
      input: z.object({
        folderId: Id.describe('Identifiant du dossier'),
        children: z.enum(['keep', 'delete']).optional(),
      }),
      annotations: { consequentialHint: true },
      run: async ({ folderId, children }) => {
        const folder = findFolder(folderId);
        const count = snap().steps.filter((s) => s.parentId === folder.id).length;
        if (count > 0 && !children) {
          throw new Error(
            `Le dossier « ${folder.name} » contient ${count} lieu(x) : préciser children = "keep" ` +
              '(les garder hors du dossier) ou "delete" (les supprimer).',
          );
        }
        await write((v) =>
          count > 0 && children
            ? ctx.api.deleteStep(tripId(), folder.id, v, children)
            : ctx.api.deleteStep(tripId(), folder.id, v),
        );
        return `Dossier « ${folder.name} » supprimé.`;
      },
    }),
    defineTool({
      name: 'create_stay',
      description:
        'Ajoute un séjour (hébergement) couvrant les nuits de checkInDate à checkOutDate : il ' +
        'apparaît le soir de chaque nuit et le matin suivant. Renvoie son identifiant.',
      input: z
        .object({
          ...stayFields,
          address: stayFields.address
            .optional()
            .describe('Adresse (absente : cherchée d’après les coordonnées)'),
          checkInTime: stayFields.checkInTime.optional(),
          checkOutTime: stayFields.checkOutTime.optional(),
          bookingRef: stayFields.bookingRef.optional(),
          notes: stayFields.notes.optional(),
        })
        .refine(stayDatesOk, { ...stayDatesMessage, path: ['checkOutDate'] }),
      run: async ({ address, ...fields }) => {
        const point = { lat: fields.lat, lng: fields.lng };
        const stay = { ...fields, address: address ?? (await addressAt(point)) };
        const created = await writeAndFind(
          (s) => s.stays,
          (v) => ctx.api.createStay(tripId(), v, defined(stay) as typeof stay),
        );
        return `Séjour « ${fields.name} » ajouté${created ? ` (id : ${created.id})` : ''}.`;
      },
    }),
    defineTool({
      name: 'update_stay',
      description:
        'Modifie un séjour : nom, position, adresse, dates et heures (les deux dates ensemble), ' +
        'réservation, notes. Seuls les champs donnés changent.',
      input: z
        .object({
          stayId: Id.describe('Identifiant du séjour'),
          name: stayFields.name.optional(),
          lat: Lat.optional(),
          lng: Lng.optional(),
          address: stayFields.address.nullable().optional(),
          checkInDate: stayFields.checkInDate.optional(),
          checkInTime: stayFields.checkInTime.optional(),
          checkOutDate: stayFields.checkOutDate.optional(),
          checkOutTime: stayFields.checkOutTime.optional(),
          bookingRef: stayFields.bookingRef.nullable().optional(),
          notes: stayFields.notes.optional(),
        })
        .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
          message: 'Latitude et longitude se modifient ensemble',
          path: ['lng'],
        })
        .refine((v) => (v.checkInDate === undefined) === (v.checkOutDate === undefined), {
          message: 'Les dates d’arrivée et de départ se modifient ensemble',
          path: ['checkOutDate'],
        })
        .refine(stayDatesOk, { ...stayDatesMessage, path: ['checkOutDate'] }),
      run: async ({ stayId, ...fields }) => {
        const stay = find(snap().stays, stayId, 'Séjour');
        const patch = defined(fields);
        if (Object.keys(patch).length === 0) throw noChange();
        await write((v) => ctx.api.updateStay(tripId(), stay.id, v, patch));
        return `Séjour « ${patch.name ?? stay.name} » modifié.`;
      },
    }),
    defineTool({
      name: 'delete_stay',
      description: 'Supprime définitivement un séjour (et ses trajets). Pas d’annulation.',
      input: z.object({ stayId: Id.describe('Identifiant du séjour') }),
      annotations: { consequentialHint: true },
      run: async ({ stayId }) => {
        const stay = find(snap().stays, stayId, 'Séjour');
        await write((v) => ctx.api.deleteStay(tripId(), stay.id, v));
        return `Séjour « ${stay.name} » supprimé.`;
      },
    }),
    defineTool({
      name: 'set_leg',
      description:
        'Crée ou remplace le trajet entre deux points consécutifs d’un jour (fromKey et toKey : ' +
        'voir legs de chaque jour dans get_trip). Distance et durée sont calculées par le routeur ' +
        'si elles sont absentes ; sans itinéraire, les donner à la main. Un trajet existant n’est ' +
        'remplacé qu’avec replace (sinon : update_leg).',
      input: z.object({
        fromKey: Id.describe('Clé du point de départ'),
        toKey: Id.describe('Clé du point d’arrivée'),
        mode: LegModeSchema.describe('Mode de transport'),
        durationMin: z
          .number()
          .int()
          .min(1)
          .max(7 * 24 * 60)
          .optional()
          .describe('Durée en minutes (saisie manuelle)'),
        distanceM: z
          .number()
          .int()
          .min(0)
          .max(40_000_000)
          .optional()
          .describe('Distance en mètres'),
        departAt: TimeOfDay.optional().describe('Heure de départ fixée HH:mm (train réservé…)'),
        bookingRef: z.string().max(200).optional(),
        notes: z.string().max(5000).optional(),
        color: FolderColor.optional(),
        replace: z
          .boolean()
          .optional()
          .describe('Remplacer le trajet existant de cette paire (saisie manuelle comprise)'),
      }),
      run: async ({ replace, ...input }) => {
        const slot = legSlots().find((p) => p.fromKey === input.fromKey && p.toKey === input.toKey);
        if (!slot) {
          throw new Error(
            'Ces deux points ne sont pas consécutifs dans un jour : voir les trajets possibles ' +
              '(legs) de chaque jour dans get_trip.',
          );
        }
        const existing = snap().legs.find(
          (l) => l.fromKey === input.fromKey && l.toKey === input.toKey,
        );
        if (existing && !replace) {
          throw new Error(
            `Un trajet existe déjà entre ces points (id : ${existing.id}) : replace: true pour le ` +
              'remplacer, ou update_leg pour le modifier.',
          );
        }
        await write((v) => ctx.api.createLeg(tripId(), v, defined(input) as typeof input));
        return `Trajet enregistré (${input.mode}) le ${slot.date}.`;
      },
    }),
    defineTool({
      name: 'update_leg',
      description:
        'Modifie un trajet existant : mode, distance et durée (null : rendues au routeur), heure ' +
        'de départ, réservation, notes, couleur (null : automatique) ; recompute relance le calcul.',
      input: z.object({
        legId: Id.describe('Identifiant du trajet (voir get_trip)'),
        mode: LegModeSchema.optional(),
        distanceM: z.number().int().min(0).max(40_000_000).nullable().optional(),
        durationMin: z
          .number()
          .int()
          .min(1)
          .max(7 * 24 * 60)
          .nullable()
          .optional(),
        departAt: TimeOfDay.nullable().optional(),
        bookingRef: z.string().max(200).nullable().optional(),
        notes: z.string().max(5000).optional(),
        color: FolderColor.nullable().optional(),
        recompute: z.literal(true).optional(),
      }),
      run: async ({ legId, ...fields }) => {
        const leg = find(snap().legs, legId, 'Trajet');
        const patch = defined(fields);
        if (Object.keys(patch).length === 0) throw noChange();
        await write((v) => ctx.api.updateLeg(tripId(), leg.id, v, patch));
        return 'Trajet modifié.';
      },
    }),
    defineTool({
      name: 'delete_leg',
      description: 'Supprime un trajet. Pas d’annulation.',
      input: z.object({ legId: Id.describe('Identifiant du trajet') }),
      annotations: { consequentialHint: true },
      run: async ({ legId }) => {
        const leg = find(snap().legs, legId, 'Trajet');
        await write((v) => ctx.api.deleteLeg(tripId(), leg.id, v));
        return 'Trajet supprimé.';
      },
    }),
    defineTool({
      name: 'update_trip',
      description:
        'Modifie le voyage : nom, période (startDate et endDate ensemble ; un jour retiré doit ' +
        'être vide), heures de début et de fin des journées.',
      input: z
        .object({
          name: z.string().trim().min(1).max(120).optional(),
          startDate: IsoDate.optional().describe('Premier jour AAAA-MM-JJ'),
          endDate: IsoDate.optional().describe('Dernier jour AAAA-MM-JJ'),
          dayStart: TimeOfDay.optional().describe('Début des journées HH:mm'),
          dayEnd: TimeOfDay.optional().describe('Fin des journées HH:mm'),
        })
        .refine((v) => (v.startDate === undefined) === (v.endDate === undefined), {
          message: 'Les dates de début et de fin se modifient ensemble',
          path: ['endDate'],
        }),
      run: async (fields) => {
        const patch = defined(fields);
        if (Object.keys(patch).length === 0) throw noChange();
        await write((v) => ctx.api.updateTrip(tripId(), v, patch));
        return 'Voyage modifié.';
      },
    }),
    defineTool({
      name: 'update_day',
      description:
        'Modifie un jour : notes, heures de début et de fin propres à ce jour (null : heures du ' +
        'voyage). Annulable par Ctrl+Z dans la page.',
      input: z.object({
        day: DayRef.describe('Date du jour AAAA-MM-JJ (voir get_trip)'),
        notes: z.string().max(5000).optional(),
        dayStart: TimeOfDay.nullable().optional(),
        dayEnd: TimeOfDay.nullable().optional(),
      }),
      run: async ({ day, ...fields }) => {
        const dayId = resolveDay(day);
        if (dayId === null) throw new Error('Préciser la date d’un jour du voyage (pas "ideas").');
        const patch = defined(fields);
        if (Object.keys(patch).length === 0) throw noChange();
        const label = describeTarget({ dayId, parentId: null });
        await command(`Modifier ${label}`, [{ kind: 'day', id: dayId, patch }]);
        return `Jour ${label} modifié.`;
      },
    }),
    defineTool({
      name: 'create_zone',
      description:
        'Dessine une zone (polygone) sur la carte du voyage : quartier à explorer, secteur à ' +
        'éviter… Visible quel que soit le jour. Renvoie son identifiant.',
      input: z.object({
        ...zoneFields,
        description: zoneFields.description.optional(),
        color: zoneFields.color.optional(),
        opacity: zoneFields.opacity.optional(),
      }),
      run: async ({ points, ...fields }) => {
        const zone = { ...defined(fields), name: fields.name, points: toLngLat(points) };
        const created = await writeAndFind(
          (s) => s.zones,
          (v) => ctx.api.createZone(tripId(), v, zone),
        );
        return `Zone « ${fields.name} » créée${created ? ` (id : ${created.id})` : ''}.`;
      },
    }),
    defineTool({
      name: 'update_zone',
      description: 'Modifie une zone : titre, description, couleur, opacité ou sommets.',
      input: z.object({
        zoneId: Id.describe('Identifiant de la zone'),
        name: zoneFields.name.optional(),
        description: zoneFields.description.optional(),
        color: zoneFields.color.optional(),
        opacity: zoneFields.opacity.optional(),
        points: zoneFields.points.optional(),
      }),
      run: async ({ zoneId, points, ...fields }) => {
        const zone = find(snap().zones, zoneId, 'Zone');
        const patch = { ...defined(fields), ...(points ? { points: toLngLat(points) } : {}) };
        if (Object.keys(patch).length === 0) throw noChange();
        await write((v) => ctx.api.updateZone(tripId(), zone.id, v, patch));
        return `Zone « ${patch.name ?? zone.name} » modifiée.`;
      },
    }),
    defineTool({
      name: 'delete_zone',
      description: 'Supprime définitivement une zone. Pas d’annulation.',
      input: z.object({ zoneId: Id.describe('Identifiant de la zone') }),
      annotations: { consequentialHint: true },
      run: async ({ zoneId }) => {
        const zone = find(snap().zones, zoneId, 'Zone');
        await write((v) => ctx.api.deleteZone(tripId(), zone.id, v));
        return `Zone « ${zone.name} » supprimée.`;
      },
    }),
  ];

  return serialized([...read, ...write_]);
}

// ——— Description du voyage (get_trip) ———

function timelineOf(s: TripSnapshot, day: { id: string; date: string }): TimelineItem[] {
  return dayTimeline(
    day.date,
    s.steps.filter((x) => x.dayId === day.id),
    s.stays,
  );
}

/** Heure locale « HH:mm », suivie du décalage en jours après minuit (« 00:30 (+1 j) »). */
function formatTime(t: LocalTime): string {
  return t.dayOffset === 0 ? t.time : `${t.time} (${t.dayOffset > 0 ? '+' : ''}${t.dayOffset} j)`;
}

/** Retard le plus grand d'une heure fixe manquée, 0 sans conflit. */
const lateOf = (issues: readonly ScheduleIssue[]) =>
  issues.reduce((m, i) => (i.kind === 'conflict' ? Math.max(m, i.lateMin) : m), 0);

/** Horaires calculés d'un élément du jour (arrivée, départ, attente, retard). */
function itemTimes(t: ScheduledItem | undefined) {
  if (!t) return {};
  return {
    arrival: formatTime(t.start),
    departure: formatTime(t.end),
    freeBeforeMin: t.freeBeforeMin || null,
    lateMin: lateOf(t.issues) || null,
  };
}

type Times = ReadonlyMap<string, ScheduledItem>;

function describePlace(s: Step, times?: Times) {
  return compact({
    kind: 'place',
    id: s.id,
    name: s.name,
    type: s.type,
    lat: s.lat,
    lng: s.lng,
    address: s.address,
    durationMin: s.durationMin,
    fixedStart: s.fixedStart,
    openingHours: s.openingHours,
    bookingRef: s.bookingRef,
    bookingUrl: s.bookingUrl,
    notes: s.notes,
    hike: s.gpx ? true : null,
    ...itemTimes(times?.get(s.id)),
  });
}

function describeFolder(group: Step, children: readonly Step[], times?: Times) {
  return compact({
    kind: 'folder',
    id: group.id,
    name: group.name,
    icon: group.icon,
    color: group.color,
    ...itemTimes(times?.get(group.id)),
    places: children.map((c) => describePlace(c, times)),
  });
}

function describeLeg(leg: Leg) {
  return compact({
    id: leg.id,
    mode: leg.mode,
    distanceM: leg.distanceM,
    durationMin: leg.durationMin,
    departAt: leg.departAt,
    bookingRef: leg.bookingRef,
    notes: leg.notes,
  });
}

/** Racines triées d'une liste (idées), dossiers avec leurs lieux triés. */
function describeList(steps: readonly Step[]) {
  return sortByPosition(steps.filter((s) => s.parentId === null)).map((s) =>
    s.kind === 'group'
      ? describeFolder(s, sortByPosition(steps.filter((c) => c.parentId === s.id)))
      : describePlace(s),
  );
}

function describeTrip(s: TripSnapshot) {
  const legs = new Map(s.legs.map((l) => [legPairKey(l.fromKey, l.toKey), l]));
  return {
    trip: compact({
      id: s.trip.id,
      name: s.trip.name,
      startDate: s.trip.startDate,
      endDate: s.trip.endDate,
      dayStart: s.trip.dayStart,
      dayEnd: s.trip.dayEnd,
      timezone: s.trip.defaultTimezone,
      role: s.role,
      canEdit: s.role === 'owner' || s.role === 'editor',
    }),
    days: s.days.map((day, i) => {
      const items = timelineOf(s, day);
      const labels = new Map(dayRoute(items).map((p) => [p.key, p.label]));
      // Horaires du jour, calculés comme dans la page (moteur de `core`).
      const bounds = resolveDayBounds(day, s.trip);
      const schedule = scheduleDay({
        date: day.date,
        steps: s.steps.filter((x) => x.dayId === day.id),
        stays: s.stays,
        legs: s.legs,
        ...bounds,
        timezone: s.trip.defaultTimezone,
      });
      const times: Times = new Map(schedule.items.map((t) => [t.key, t]));
      const legTimes = new Map(schedule.legs.map((l) => [legPairKey(l.fromKey, l.toKey), l]));
      return compact({
        id: day.id,
        number: i + 1,
        date: day.date,
        dayStart: bounds.dayStart,
        dayEnd: bounds.dayEnd,
        notes: day.notes,
        summary: schedule.summary,
        items: items.map((item) =>
          item.kind === 'stay'
            ? compact({
                kind: 'stay',
                stayId: item.stay.id,
                key: item.key,
                name: item.stay.name,
                label: item.label,
                ...itemTimes(times.get(item.key)),
              })
            : item.kind === 'group'
              ? describeFolder(item.group, item.children, times)
              : describePlace(item.step, times),
        ),
        legs: requiredLegs(items).map((r) => {
          const pair = legPairKey(r.fromKey, r.toKey);
          const leg = legs.get(pair);
          const t = legTimes.get(pair);
          return {
            fromKey: r.fromKey,
            toKey: r.toKey,
            from: labels.get(r.fromKey),
            to: labels.get(r.toKey),
            ...(t
              ? compact({
                  depart: formatTime(t.depart),
                  arrive: formatTime(t.arrive),
                  durationMin: t.durationMin,
                  freeBeforeMin: t.freeBeforeMin || null,
                  lateMin: lateOf(t.issues) || null,
                })
              : {}),
            leg: leg ? describeLeg(leg) : null,
          };
        }),
      });
    }),
    ideas: describeList(s.steps.filter((x) => x.dayId === null)),
    stays: s.stays.map((stay) => compact({ ...stay })),
    zones: s.zones.map((zone) => ({
      id: zone.id,
      name: zone.name,
      description: zone.description,
      color: zone.color,
      opacity: zone.opacity,
      points: zone.points.map(([lng, lat]) => ({ lat, lng })),
    })),
  };
}

/** Centre des lieux du voyage (biais de la recherche), ou null s'il n'en a aucun. */
function tripCenter(s: TripSnapshot): { lat: number; lng: number } | null {
  const points = [
    ...s.steps.flatMap((x) =>
      x.lat !== null && x.lng !== null ? [{ lat: x.lat, lng: x.lng }] : [],
    ),
    ...s.stays.map((x) => ({ lat: x.lat, lng: x.lng })),
  ];
  if (points.length === 0) return null;
  const sum = points.reduce((a, p) => ({ lat: a.lat + p.lat, lng: a.lng + p.lng }), {
    lat: 0,
    lng: 0,
  });
  return { lat: sum.lat / points.length, lng: sum.lng / points.length };
}

/** Sommets d'une zone dans l'ordre de l'API (GeoJSON : `[longitude, latitude]`). */
function toLngLat(points: readonly { lat: number; lng: number }[]): [number, number][] {
  return points.map((p) => [p.lng, p.lat]);
}
