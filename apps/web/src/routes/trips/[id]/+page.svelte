<script lang="ts">
  import {
    POI_CATEGORIES,
    POI_MIN_ZOOM,
    bboxCenter,
    dayTimeline,
    legColorVar,
    legPairKey,
    planOfflineTiles,
    proposeFixes,
    tripBboxes,
    resolveDayBounds,
    scheduleDay,
    sortByPosition,
    ZONE_OPACITY_DEFAULT,
    type BatchOp,
    type Day,
    type Fix,
    type IdeasImportInput,
    type Leg,
    type LegMode,
    type LegPatch,
    type Place,
    type Poi,
    type PoiCategory,
    type Role,
    type ScheduledItem,
    type Stay,
    type Step,
    type StepPatch,
    type StayItem,
    type TopResult,
    type TopScope,
    type TripSnapshot,
    type Zone,
    toKml,
  } from '@mytrips/core';
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import {
    ApiError,
    applyBatch,
    createLeg,
    deleteGpx,
    deleteStepPhoto,
    putGpx,
    putStepPhoto,
    stepPhotoUrl,
    createStay,
    createStep,
    importIdeas,
    deleteLeg,
    createInvitation,
    deleteMember,
    deleteTrip,
    deleteStay,
    deleteStep,
    explorePois,
    getTrip,
    placeAbout,
    topPlaces,
    putMember,
    reversePlace,
    searchPlaces,
    updateLeg,
    updateStay,
    updateTrip,
    createZone,
    updateZone,
    deleteZone,
    type MapView,
  } from '#lib/api.ts';
  import { dayHoursLabel, dayTitle, formatPeriod, plural } from '#lib/format.ts';
  import { mapPoints, stayIdOfKey, type MapPoint } from '#lib/map/points.ts';
  import { createBasemapPoiFinder } from '#lib/map/basemapPois.ts';
  import type { LngLat, ZoneTool } from '#lib/map/zones.ts';
  import {
    legPopupContent,
    placeAtPoint,
    placePopupContent,
    poiPopupContent,
    stayPopupContent,
    stepPopupContent,
    zonePopupContent,
    type FocusTarget,
    type PopupTarget,
  } from '#lib/map/popups.ts';
  import { poiStepInput, sameView } from '#lib/poi/explore.ts';
  import {
    placeInfo,
    poiInfo,
    stayInfo,
    stepInfo,
    type PlaceInfoSubject,
  } from '#lib/places/info.ts';
  import PlaceInfoDialog from '#lib/components/places/PlaceInfoDialog.svelte';
  import { topPlaceToPoi } from '#lib/poi/top.ts';
  import {
    dayHikeLines,
    dayLegLines,
    isManual,
    newLegAutoColor,
    suggestionFor,
    type DayPair,
  } from '#lib/legs/legs.ts';
  import { endDrag, type DropTarget } from '#lib/steps/dnd.svelte.ts';
  import { samePoint } from '#lib/steps/coords.ts';
  import { positionAt } from '#lib/steps/moves.ts';
  import {
    moveToEndOp,
    placeMenuEntries,
    stepMenuEntries,
    type MenuPoint,
  } from '#lib/steps/contextMenu.ts';
  import { createSerialQueue } from '#lib/serial.ts';
  import { pageHeader } from '#lib/page-header.svelte.ts';
  import { createHistory, inverseOps } from '#lib/schedule/history.ts';
  import { isGpxFile, readGpxFile } from '#lib/gpx/import.ts';
  import { PLAN_STYLE_URL } from '#lib/map/styles.ts';
  import { connection } from '#lib/offline/connection.svelte.ts';
  import { TILE_CACHE, offlineStore } from '#lib/offline/instance.ts';
  import { isNetworkError, loadWithFallback } from '#lib/offline/load.ts';
  import { forgetLastTrip, saveLastTrip, summaryFromSnapshot } from '#lib/home.ts';
  import { removeTrip, upsertTrip } from '#lib/trips/tripList.svelte.ts';
  import { buildDayViews } from '#lib/trips/dayViews.ts';
  import { glyphUrls, prefetchAll, resolveTileTemplate, tileUrl } from '#lib/offline/prefetch.ts';
  import type { PreparedTrip } from '#lib/offline/store.ts';
  import OfflineBanner from '#lib/components/offline/OfflineBanner.svelte';
  import OfflineDialog from '#lib/components/offline/OfflineDialog.svelte';
  import Redo2 from 'lucide-svelte/icons/redo-2';
  import Share2 from 'lucide-svelte/icons/share-2';
  import FolderPlus from 'lucide-svelte/icons/folder-plus';
  import Undo2 from 'lucide-svelte/icons/undo-2';
  import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
  import ContextMenu, { type MenuEntry } from '#lib/components/ContextMenu.svelte';
  import DayTabs from '#lib/components/DayTabs.svelte';
  import ShareDialog from '#lib/components/ShareDialog.svelte';
  import SplitPane from '#lib/components/SplitPane.svelte';
  import TripFormDialog, { type TripFormValues } from '#lib/components/TripFormDialog.svelte';
  import TripMap from '#lib/components/TripMap.svelte';
  import ExplorePanel from '#lib/components/poi/ExplorePanel.svelte';
  import SearchPanel from '#lib/components/places/SearchPanel.svelte';
  import LegEditor from '#lib/components/legs/LegEditor.svelte';
  import LegTile from '#lib/components/legs/LegTile.svelte';
  import NewPlaceDialog from '#lib/components/steps/NewPlaceDialog.svelte';
  import DeleteGroupDialog from '#lib/components/steps/DeleteGroupDialog.svelte';
  import GroupDialog, { type GroupValues } from '#lib/components/steps/GroupDialog.svelte';
  import ImportMyMapsDialog from '#lib/components/steps/ImportMyMapsDialog.svelte';
  import ExportMyMapsDialog from '#lib/components/steps/ExportMyMapsDialog.svelte';
  import MyMapsMenu from '#lib/components/steps/MyMapsMenu.svelte';
  import { downloadText } from '#lib/download.ts';
  import { resizePhoto } from '#lib/photos/resize.ts';
  import { loadPlaceForecast, loadPlaceWeather } from '#lib/weather/openMeteo.ts';
  import {
    dayKmlDocument,
    ideasKmlDocument,
    kmlFileName,
    type MyMapsExportOptions,
  } from '#lib/mymaps/export.ts';
  import IdeasPanel from '#lib/components/steps/IdeasPanel.svelte';
  import StayDialog, { type StayValues } from '#lib/components/steps/StayDialog.svelte';
  import StepEditor, { type NewPlaceResult } from '#lib/components/steps/StepEditor.svelte';
  import Timeline from '#lib/components/steps/Timeline.svelte';
  import ZoneDialog, { type ZoneValues } from '#lib/components/zones/ZoneDialog.svelte';
  import LayoutSwitch from '#lib/components/LayoutSwitch.svelte';
  import { readLayout, saveLayout, type LayoutId } from '#lib/layout.ts';
  import DaySummary from '#lib/components/schedule/DaySummary.svelte';
  import DensitySwitch from '#lib/components/schedule/DensitySwitch.svelte';
  import { readDensity, saveDensity, type DensityId } from '#lib/density.ts';
  import ReorganizePanel from '#lib/components/schedule/ReorganizePanel.svelte';

  let snapshot = $state<TripSnapshot | null>(null);
  let status = $state<'loading' | 'ready' | 'not_found' | 'error'>('loading');
  let loadError = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let selectedDay = $state<string | null>(null);
  /** Affichage de la journée (liste ou plein écran), mémorisé par appareil. */
  let layout = $state<LayoutId>(readLayout());
  /** Plein écran : carte ou timeline des jours en colonnes. */
  let boardMode = $state<'map' | 'timeline'>('timeline');

  function changeLayout(id: LayoutId) {
    layout = id;
    saveLayout(id);
  }

  /** Taille des lieux des jours (normale ou compacte, comme les idées), mémorisée par appareil. */
  let density = $state<DensityId>(readDensity());

  function changeDensity(id: DensityId) {
    density = id;
    saveDensity(id);
  }
  let editing = $state(false);
  let sharing = $state(false);
  /** Suppression du voyage en attente de confirmation (depuis ses paramètres). */
  let deletingTrip = $state(false);
  /** Modification de période en attente de confirmation (jours non vides à supprimer). */
  let pendingPeriod = $state<{ values: TripFormValues; dates: string[] } | null>(null);
  /**
   * Fenêtre d'ajout ouverte : choix d'un nouveau lieu (bouton « Ajouter un lieu » de la carte), dossier
   * (jour de l'en-tête, ou idées) ou import Google My Maps (dans un jour, ou les idées).
   */
  let adding = $state<
    | { kind: 'place' }
    | { kind: 'group'; dayId: string | null }
    | { kind: 'import'; dayId: string | null }
    | null
  >(null);
  /** Export Google My Maps ouvert : d'un jour, ou des idées (null). */
  let exporting = $state<{ dayId: string | null } | null>(null);
  /** Lieu choisi, à compléter dans la fenêtre « Nouveau lieu » (étape, idée ou séjour). */
  let newPlace = $state<Place | null>(null);
  /** Ce qu'Explorer sait déjà d'un lieu ajouté par « Ajouter… ». */
  type PlaceExtra = Pick<Step, 'wikidata' | 'openingHours' | 'notes'>;
  const NO_EXTRA: PlaceExtra = { wikidata: null, openingHours: null, notes: '' };
  let editingStepId = $state<string | null>(null);
  let editingStayId = $state<string | null>(null);
  /** Tracé d'une zone ou modification de sa forme sur la carte (brut : passé tel quel). */
  let zoneTool = $state.raw<ZoneTool | null>(null);
  /** Zone qui vient d'être tracée, à nommer dans la fenêtre « Nouvelle zone ». */
  let newZonePoints = $state.raw<LngLat[] | null>(null);
  /** Forme modifiée en cours d'enregistrement, affichée à la place de l'ancienne. */
  let pendingShape = $state.raw<{ zoneId: string; points: LngLat[] } | null>(null);
  let editingZoneId = $state<string | null>(null);
  /** Zone en attente de confirmation de suppression. */
  let deletingZone = $state<Zone | null>(null);
  let deletingGroup = $state<Step | null>(null);
  /** Étape (ou dossier vide) en attente de confirmation de suppression. */
  let deletingStep = $state<Step | null>(null);
  /** Hébergement dont la suppression attend confirmation (info-bulle « H »). */
  let deletingStay = $state<Stay | null>(null);
  /** Fiche « Informations » ouverte : le lieu décrit, et où centrer la carte. */
  let info = $state<{ subject: PlaceInfoSubject; center: FocusTarget | null } | null>(null);
  /**
   * « Ajouter… » d'un lieu d'Explorer : entité Wikidata et horaires repris dans la fenêtre
   * « Nouveau lieu » (vide pour un lieu choisi autrement).
   */
  let newPlaceExtra = $state<PlaceExtra>(NO_EXTRA);
  let highlighted = $state<string | null>(null);
  /** Lieu choisi dans la colonne ou sur la carte (popup ouverte) : reste mis en évidence. */
  let selectedKey = $state<string | null>(null);
  /** Demande de centrage et de popup pour la carte (`seq` change à chaque clic). */
  // Brut : remplacé d'un bloc, et un résultat de recherche (`place`) n'y devient pas un proxy.
  let mapFocus = $state.raw<{ target: FocusTarget; seq: number } | null>(null);
  let mapView = $state<MapView | null>(null);
  const mapCenter = $derived(mapView ? bboxCenter(mapView.bbox) : null);
  /**
   * Panneau gauche à la place de la journée, ouvert par les outils de la carte : découverte de lieux
   * (« Explorer la zone », avec ses pastilles sur la carte) ou recherche (« Rechercher »).
   */
  let sidePanel = $state<'explore' | 'search' | null>(null);
  const exploring = $derived(sidePanel === 'explore');
  /** Résultat de « Rechercher » choisi (popup ouverte) ; brut : comparé par identité à la liste. */
  let selectedPlace = $state.raw<Place | null>(null);
  let poiCategories = $state<PoiCategory[]>([]);
  let pois = $state<Poi[]>([]);
  let poiStatus = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
  let poiError = $state<string | null>(null);
  /** Vue de la carte lors de la dernière recherche (pour proposer de relancer). */
  let searchedView = $state<MapView | null>(null);
  let selectedPoi = $state<string | null>(null);
  let hoveredPoi = $state<string | null>(null);
  let poiRequest = 0;
  /** Incontournables : portée choisie (null : inactifs), résultat et centre de la recherche. */
  let topScope = $state<TopScope | null>(null);
  let topResult = $state.raw<TopResult | null>(null);
  let topStatus = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
  let topError = $state<string | null>(null);
  let topView = $state<MapView | null>(null);
  let topRequest = 0;
  /** Lieux du panneau et de la carte : incontournables (déjà classés) ou lieux découverts. */
  const shownPois = $derived(
    topScope ? (topResult?.places ?? []).map((p, i) => topPlaceToPoi(p, i)) : pois,
  );
  /** Lieux dessinés par le fond « Plan OSM France » : toutes les catégories de la découverte. */
  const findBasemapPois = createBasemapPoiFinder((area, zoom) =>
    explorePois({ bbox: area, zoom }, POI_CATEGORIES),
  );
  let editingLegId = $state<string | null>(null);
  /** Saisie manuelle d'un trajet sans itinéraire trouvé. */
  let manualLeg = $state<{ pair: DayPair; mode: LegMode } | null>(null);
  /** Trajets saisis à la main retirés par un réordonnancement : proposés à la reprise. */
  let removedLegs = $state<Leg[]>([]);
  let reorganizing = $state(false);
  /** Annuler / rétablir : modifications et déplacements (pas les créations ni suppressions). */
  const history = createHistory();
  let canUndo = $state(false);
  let canRedo = $state(false);
  const syncHistory = () => {
    canUndo = history.canUndo;
    canRedo = history.canRedo;
  };
  const writes = createSerialQueue();

  const id = $derived(page.params.id ?? '');
  const trip = $derived(snapshot?.trip);
  /** Hors ligne : consultation seule, comme pour un lecteur (viewer). */
  const online = $derived(connection.online);
  const canEdit = $derived(online && (snapshot?.role === 'owner' || snapshot?.role === 'editor'));
  /** Date de la copie affichée hors ligne (null : données fraîches). */
  let savedAt = $state<string | null>(null);
  /** Préparation hors ligne : fenêtre, voyage préparé, progression. */
  let offlineOpen = $state(false);
  let prepared = $state<PreparedTrip | null>(null);
  let usedBytes = $state<number | null>(null);
  let offlineProgress = $state<{ done: number; total: number } | null>(null);
  let offlineError = $state<string | null>(null);
  const offlinePlan = $derived(
    offlineOpen && snapshot ? planOfflineTiles(tripBboxes(snapshot)) : null,
  );
  const isOwner = $derived(snapshot?.role === 'owner');
  const days = $derived(snapshot?.days ?? []);
  const steps = $derived(snapshot?.steps ?? []);
  const stays = $derived(snapshot?.stays ?? []);
  const day = $derived(days.find((d) => d.id === selectedDay) ?? null);
  const items = $derived(
    day
      ? dayTimeline(
          day.date,
          steps.filter((s) => s.dayId === day.id),
          stays,
        )
      : [],
  );
  /** Idées : étapes et dossiers sans jour (racines et étapes rangées dans un dossier d'idées). */
  const ideas = $derived(steps.filter((s) => s.dayId === null));
  const points = $derived(mapPoints({ days, steps, stays }, selectedDay));
  const editingStep = $derived(steps.find((s) => s.id === editingStepId) ?? null);
  const editingStay = $derived(stays.find((s) => s.id === editingStayId) ?? null);
  /** Zones du voyage (une copie hors ligne antérieure aux zones n'en a pas). */
  const zones = $derived(snapshot?.zones ?? []);
  const editingZone = $derived(zones.find((z) => z.id === editingZoneId) ?? null);
  /** Zones sur la carte (forme en cours d'enregistrement comprise). */
  const shownZones = $derived(
    pendingShape
      ? zones.map((z) =>
          z.id === pendingShape?.zoneId ? { ...z, points: pendingShape.points } : z,
        )
      : zones,
  );
  /** Zones sur la carte, plus celle qui vient d'être tracée tant qu'on la nomme. */
  const mapZones = $derived(
    newZonePoints
      ? [
          ...shownZones,
          {
            id: '',
            name: '',
            description: '',
            color: 0,
            opacity: ZONE_OPACITY_DEFAULT,
            points: newZonePoints,
          },
        ]
      : shownZones,
  );
  const dayLabel = $derived(day ? `J${days.indexOf(day) + 1}` : null);
  const legs = $derived(snapshot?.legs ?? []);
  const legLines = $derived(exploring ? [] : [...dayHikeLines(items), ...dayLegLines(items, legs)]);
  const editingLeg = $derived(legs.find((l) => l.id === editingLegId) ?? null);

  /** Données d'un jour pour le moteur d'horaires. */
  function dayInput(d: Day) {
    if (!trip) throw new Error('Voyage non chargé');
    return {
      date: d.date,
      steps: steps.filter((s) => s.dayId === d.id),
      stays,
      legs,
      ...resolveDayBounds(d, trip),
      timezone: trip.defaultTimezone,
    };
  }
  const schedules = $derived(
    new Map(trip ? days.map((d) => [d.id, scheduleDay(dayInput(d))]) : []),
  );
  /** Modèle de chaque jour, partagé par les deux affichages (voir lib/trips/dayViews.ts). */
  const dayViews = $derived(buildDayViews({ days, steps, stays, legs }, schedules));
  const dayView = $derived(dayViews.find((v) => v.day.id === selectedDay) ?? null);
  /** Visite planifiée d'une étape (date et horaires) : vérification des horaires d'ouverture. */
  function visitOf(step: Step | null | undefined) {
    const view = step?.dayId ? dayViews.find((v) => v.day.id === step.dayId) : null;
    const time = step && view?.times.get(step.id);
    return view && time ? { date: view.day.date, start: time.start, end: time.end } : null;
  }
  /** Visite planifiée de l'étape modifiée. */
  const editingVisit = $derived(
    visitOf(editingStepId ? steps.find((s) => s.id === editingStepId) : null),
  );
  const labels = $derived(dayView?.labels ?? new Map<string, string>());
  const times = $derived(dayView?.times ?? new Map<string, ScheduledItem>());
  /** Paires de trajets de tous les jours : la tuile d'un trajet se trouve par son départ. */
  const pairs = $derived(new Map(dayViews.flatMap((v) => [...v.pairs])));
  const alerts = $derived(
    new Set(
      [...schedules]
        .filter(([, sc]) => sc.summary.conflictCount > 0 || sc.summary.overrunMin > 0)
        .map(([dayId]) => dayId),
    ),
  );
  /** Propositions de réorganisation du jour affiché (calculées à l'ouverture du panneau). */
  const fixes = $derived.by((): Fix[] => {
    if (!reorganizing || !day || !trip) return [];
    const index = days.indexOf(day);
    const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const otherDays = days
      .filter((d) => d.id !== day.id)
      .map((d) => {
        const bounds = resolveDayBounds(d, trip);
        const summary = schedules.get(d.id)?.summary;
        const used = (summary?.onSiteMin ?? 0) + (summary?.travelMin ?? 0);
        return {
          dayId: d.id,
          label: `J${days.indexOf(d) + 1}`,
          freeMin: minutes(bounds.dayEnd) - minutes(bounds.dayStart) - used,
        };
      });
    const next = days[index + 1];
    return proposeFixes({
      ...dayInput(day),
      dayId: day.id,
      otherDays,
      nextDay: next ? { dayId: next.id, label: `J${index + 2}` } : null,
    });
  });
  /** Références des lieux déjà dans le voyage : OSM (découverte) et Wikidata (incontournables). */
  const addedRefs = $derived(
    new Set(steps.flatMap((s) => [s.osmRef, s.wikidata ?? null]).filter((r) => r !== null)),
  );
  /** Étape du voyage correspondant à un lieu de la découverte ou à un incontournable. */
  const stepOfPoi = (poi: Pick<Poi, 'osmRef' | 'wikidata'>) =>
    poi.osmRef
      ? steps.find((x) => x.osmRef === poi.osmRef)
      : poi.wikidata
        ? steps.find((x) => x.wikidata === poi.wikidata)
        : undefined;
  const zoomTooLow = $derived(mapView !== null && mapView.zoom < POI_MIN_ZOOM);
  const poiStale = $derived(
    mapView !== null && searchedView !== null && !sameView(mapView, searchedView),
  );
  const topStale = $derived(mapView !== null && topView !== null && !sameView(mapView, topView));

  async function load() {
    try {
      const tripId = id;
      const result = await loadWithFallback({
        online: connection.online,
        fetch: () => getTrip(tripId),
        readCopy: () => offlineStore.loadTrip<TripSnapshot>(tripId),
        writeCopy: async (data) => {
          await offlineStore.saveTrip(tripId, data);
          // La liste hors ligne doit contenir ce voyage, même ouvert après elle.
          await offlineStore.upsertTripInList(summaryFromSnapshot(data));
        },
        onNetworkError: () => connection.markOffline(),
      });
      snapshot = result.data;
      savedAt = result.savedAt;
      status = 'ready';
      if (selectedDay && !snapshot.days.some((d) => d.id === selectedDay)) selectedDay = null;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        status = 'not_found';
        // Supprimé ou plus partagé : ni dans la liste de l'en-tête, ni rouvert par « / ».
        removeTrip(id);
        forgetLastTrip(id);
      } else {
        status = 'error';
        loadError = e instanceof Error ? e.message : String(e);
      }
    }
  }

  $effect(() => {
    if (!id) return;
    // La page est réutilisée d'un voyage à l'autre : l'historique ne vaut que pour ce voyage.
    // « / » rouvrira ce voyage (il n'y a plus de page d'accueil) ; dès l'ouverture, pour ne pas
    // dépendre de la fin du chargement. Un voyage introuvable est oublié (voir load).
    saveLastTrip(id);
    untrack(() => {
      history.clear();
      syncHistory();
      reorganizing = false;
    });
    load();
  });

  // Au retour du réseau : données fraîches, édition à nouveau possible.
  $effect(() => connection.onReconnect(() => load()));

  /** Applique une modification ; sur conflit de version, recharge le voyage et prévient. */
  function apply(action: () => Promise<TripSnapshot | void>) {
    // Écritures en file : chacune part avec la version du voyage laissée par la précédente.
    return writes(async () => {
      try {
        const before = snapshot?.legs ?? [];
        const next = await action();
        snapshot = next ?? (await getTrip(id));
        notice = null;
        // Copie hors ligne : objet brut ($state.snapshot), un proxy Svelte n'est pas clonable.
        offlineStore.saveTrip(id, $state.snapshot(snapshot)).catch(() => undefined);
        const after = new Set(snapshot.legs.map((l) => l.id));
        const gone = before.filter((l) => !after.has(l.id) && isManual(l));
        if (gone.length > 0) removedLegs = [...gone, ...removedLegs].slice(0, 10);
      } catch (e) {
        if (isNetworkError(e)) {
          connection.markOffline();
          throw new Error('Hors ligne : la modification n’a pas été enregistrée.', { cause: e });
        }
        if (e instanceof ApiError && e.code === 'version_conflict') {
          // Les inverses enregistrés ne correspondent plus à l'état du voyage.
          history.clear();
          syncHistory();
          await load();
          notice = e.message;
          return;
        }
        throw e;
      }
    });
  }

  /** Comme apply, mais affiche l'erreur dans le bandeau (actions sans fenêtre : glisser, monter…). */
  async function applyQuietly(action: () => Promise<TripSnapshot | void>) {
    try {
      await apply(action);
    } catch (e) {
      notice = e instanceof Error ? e.message : String(e);
    }
  }

  const version = () => snapshot?.trip.version ?? 0;

  async function saveTrip(values: TripFormValues, force = false) {
    if (!trip) return;
    try {
      await apply(() => updateTrip(id, trip.version, values, { force }));
      editing = false;
      pendingPeriod = null;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'days_not_empty') {
        editing = false;
        pendingPeriod = { values, dates: (e.body.dates as string[]) ?? [] };
        return;
      }
      throw e;
    }
  }

  async function confirmDeleteTrip() {
    await deleteTrip(id);
    removeTrip(id);
    forgetLastTrip(id);
    deletingTrip = false;
    // « / » ouvre un autre voyage, ou propose d'en créer un.
    await goto(resolve('/'), { replaceState: true });
  }

  /** Crée un lien d'invitation et renvoie son URL complète. */
  async function inviteMember(role: Role) {
    const { token } = await createInvitation(id, role);
    return `${location.origin}/invitation/${token}`;
  }

  async function changeMemberRole(email: string, role: Role) {
    await apply(() => putMember(id, email, role));
  }

  async function removeMember(email: string) {
    await apply(() => deleteMember(id, email));
  }

  /** Recherche biaisée vers le centre de la carte. */
  const search = (q: string) => searchPlaces(q, mapCenter);

  /** La carte est affichée (pas en « Plein écran » sur la timeline) : choix d'un point possible. */
  const mapVisible = $derived(layout !== 'board' || boardMode === 'map');

  /** Bouton « Ajouter un lieu » de la carte : choix du lieu (sur la carte ou par coordonnées). */
  function openNewPlace() {
    adding = { kind: 'place' };
  }

  /**
   * Lieu choisi : la fenêtre « Nouveau lieu » prend le relais pour le compléter. Ignoré si la
   * fenêtre de choix a été fermée entre-temps (réponse tardive du géocodage inverse).
   */
  function chooseNewPlace(place: Place) {
    if (adding?.kind !== 'place') return;
    adding = null;
    fillNewPlace(place);
  }

  /** Fenêtre « Nouveau lieu » préremplie (`extra` : ce qu'Explorer sait déjà du lieu). */
  function fillNewPlace(place: Place, extra: PlaceExtra = NO_EXTRA) {
    newPlaceExtra = extra;
    newPlace = place;
  }

  /** Brouillon d'étape tiré du lieu choisi, pour la fenêtre « Nouveau lieu ». */
  function placeDraft(place: Place): Step {
    return {
      id: '',
      dayId: selectedDay,
      parentId: null,
      position: '',
      kind: 'step',
      type: place.type,
      name: place.name.slice(0, 200),
      lat: place.lat,
      lng: place.lng,
      address: place.address,
      exitLat: null,
      exitLng: null,
      durationMin: 0,
      fixedStart: null,
      timezone: null,
      openingHours: newPlaceExtra.openingHours,
      wikidata: newPlaceExtra.wikidata,
      osmRef: place.osmRef,
      bookingRef: null,
      bookingUrl: null,
      notes: newPlaceExtra.notes,
      gpx: null,
      useElevation: false,
      durationManual: false,
      icon: null,
      color: null,
    };
  }

  /**
   * « Ajouter » de la fenêtre « Nouveau lieu » : une étape (jour ou idées) ou un séjour. Point
   * déplacé dans la fenêtre (ou randonnée placée au début de son tracé GPX) : l'adresse devient
   * celle du lieu le plus proche, comme à l'édition, et l'étape n'est plus ce lieu OSM.
   */
  async function createNewPlace(result: NewPlaceResult) {
    const place = newPlace;
    if (!place) return;
    const first = result.kind === 'step' ? result.input.gpx?.track[0] : undefined;
    const point = first
      ? { lat: first[0], lng: first[1] }
      : result.kind === 'step'
        ? { lat: result.input.lat!, lng: result.input.lng! }
        : { lat: result.values.lat, lng: result.values.lng };
    // Photo réduite avant la création : une image illisible s'affiche dans la fenêtre, sans rien créer.
    const photo = result.kind === 'step' && result.photo ? await resizePhoto(result.photo) : null;
    const moved = !samePoint(place, point);
    let address = place.address;
    if (moved) address = (await reversePlace(point).catch(() => null))?.address ?? null;
    if (result.kind === 'step') {
      // Lieu déplacé : ce n'est plus l'élément OSM ni l'entité Wikidata d'origine.
      const osmRef = moved ? null : (result.input.osmRef ?? null);
      const wikidata = moved ? null : (result.input.wikidata ?? null);
      const known = new Set(steps.map((s) => s.id));
      await apply(() => createStep(id, version(), { ...result.input, address, osmRef, wikidata }));
      if (photo) {
        // Le lieu créé : la seule nouvelle étape de ce nom et de ce point. Après un conflit de
        // version (voyage rechargé sans création) ou une création simultanée ambiguë, rien.
        const created = steps.filter(
          (s) =>
            !known.has(s.id) &&
            s.kind === 'step' &&
            s.name === result.input.name &&
            s.lat === point.lat &&
            s.lng === point.lng,
        );
        if (created.length === 1) {
          // Le lieu existe déjà : un échec de la photo ne l'annule pas, il est signalé.
          await applyQuietly(() => putStepPhoto(id, created[0]!.id, version(), photo));
        } else {
          notice = 'Photo non ajoutée : ouvrez le lieu pour l’ajouter.';
        }
      }
    } else {
      await apply(() => createStay(id, version(), { ...result.values, address }));
    }
    newPlace = null;
  }

  /** Randonnée créée depuis un fichier GPX (analysé dans le navigateur), dans le jour affiché. */
  async function addHikeFromFile(file: File) {
    try {
      const { name, gpx } = await readGpxFile(file);
      await apply(() =>
        createStep(id, version(), {
          dayId: selectedDay,
          type: 'hike',
          name: name.slice(0, 200),
          gpx,
        }),
      );
    } catch (e) {
      notice = e instanceof Error ? e.message : String(e);
    }
  }

  /** Fichiers GPX glissés depuis l'ordinateur sur la timeline (pas les étapes déplacées). */
  function onFileDragOver(event: DragEvent) {
    if (canEdit && event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  function onFileDrop(event: DragEvent) {
    const files = [...(event.dataTransfer?.files ?? [])].filter(isGpxFile);
    if (!canEdit || files.length === 0) return;
    event.preventDefault();
    for (const file of files) addHikeFromFile(file);
  }

  async function importGpx(file: File) {
    const stepId = editingStepId;
    if (!stepId) return;
    const { gpx } = await readGpxFile(file);
    await apply(() => putGpx(id, stepId, version(), gpx));
  }

  /** Photo du lieu modifié : réduite dans le navigateur, puis envoyée (remplace l'ancienne). */
  async function uploadPhoto(file: File) {
    const stepId = editingStepId;
    if (!stepId) return;
    const blob = await resizePhoto(file);
    await apply(() => putStepPhoto(id, stepId, version(), blob));
  }

  async function removePhoto() {
    const stepId = editingStepId;
    if (!stepId) return;
    await apply(() => deleteStepPhoto(id, stepId, version()));
  }

  async function removeGpx() {
    const stepId = editingStepId;
    if (!stepId) return;
    await apply(() => deleteGpx(id, stepId, version()));
  }

  /** Nouveau dossier : dans le jour de l'en-tête où il a été demandé, ou dans les idées. */
  async function addGroup(values: GroupValues) {
    const dayId = adding?.kind === 'group' ? adding.dayId : selectedDay;
    await apply(() => createStep(id, version(), { dayId, kind: 'group', ...values }));
    adding = null;
  }

  /** Dossiers d'un jour ou des idées (racines) : destinations d'un import My Maps. */
  const importGroups = $derived.by(() => {
    const a = adding;
    if (a?.kind !== 'import') return [];
    return sortByPosition(
      steps.filter((s) => s.kind === 'group' && s.parentId === null && s.dayId === a.dayId),
    ).map((g) => ({ id: g.id, name: g.name }));
  });
  const importDay = $derived.by(() => {
    const a = adding;
    return a?.kind === 'import' ? (days.find((d) => d.id === a.dayId) ?? null) : null;
  });

  /** Ce qu'exporte la fenêtre « Exporter vers Google My Maps » (jour ou idées). */
  const exportTarget = $derived.by(() => {
    if (!exporting || !trip) return null;
    const target = exporting.dayId ? dayViews.find((v) => v.day.id === exporting?.dayId) : null;
    if (exporting.dayId && !target) return null;
    const title = target ? dayTitle(target.day.date) : 'Idées';
    const count = target
      ? target.items.reduce((n, i) => n + (i.kind === 'group' ? i.children.length : 1), 0)
      : ideas.filter((s) => s.kind === 'step').length;
    return {
      view: target,
      title,
      subtitle: `${title} · ${plural(count, 'lieu', 'lieux')}`,
      fileName: kmlFileName(trip.name, target ? target.day.date : 'idées'),
    };
  });

  /** Couleur du thème (variable CSS) en #rrggbb, pour le fichier KML. */
  function themeColor(cssVar: string): string | undefined {
    const value = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
    return /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
  }

  /** Fichier KML du jour ou des idées, téléchargé par le navigateur (sans passer par l'API). */
  function exportMyMaps(options: MyMapsExportOptions) {
    const target = exportTarget;
    if (!target || !trip) return;
    const name = `${trip.name} · ${target.title}`;
    const doc = target.view
      ? dayKmlDocument(target.view, name, options, themeColor)
      : ideasKmlDocument(ideas, name, options, themeColor);
    downloadText(target.fileName, toKml(doc), 'application/vnd.google-earth.kml+xml');
    exporting = null;
  }

  /** Import Google My Maps : tous les lieux en une écriture, dans la destination choisie. */
  async function importMyMaps(payload: IdeasImportInput) {
    await apply(() => importIdeas(id, version(), payload));
    adding = null;
  }

  /** Dossier modifié (nom, icône, couleur) : seuls les champs changés, annulable. */
  async function saveGroup(values: GroupValues) {
    const group = editingStep;
    if (!group) return;
    const patch: StepPatch = {};
    if (values.name !== group.name) patch.name = values.name;
    if (values.icon !== (group.icon ?? null)) patch.icon = values.icon;
    if (values.color !== (group.color ?? null)) patch.color = values.color;
    if (Object.keys(patch).length > 0) {
      await runCommand(`Modifier ${group.name}`, [{ kind: 'step', id: group.id, patch }]);
    }
    editingStepId = null;
  }

  async function saveStay(values: StayValues) {
    const stayId = editingStayId;
    if (!stayId) return;
    await apply(() => updateStay(id, stayId, version(), values));
    editingStayId = null;
  }

  async function confirmDeleteStay() {
    const stay = deletingStay;
    if (!stay) return;
    await apply(() => deleteStay(id, stay.id, version()));
    deletingStay = null;
  }

  /** Fiche « Informations » d'un lieu ; « Centrer » cadre la carte sur lui (carte affichée). */
  function openInfo(subject: PlaceInfoSubject, center: FocusTarget | null) {
    info = { subject, center: mapVisible ? center : null };
  }

  /**
   * « Centrer sur la carte » de la fiche : cible lue avant de fermer. Un `{@const}` du bloc
   * `{#if info}` est un dérivé : lu après `info = null`, il serait recalculé sur `null` (page
   * d'erreur 500).
   */
  function centerOnInfo() {
    const target = info?.center;
    info = null;
    if (target) focusMap(target);
  }

  /** Lieu d'Explorer en lieu à ajouter (fenêtre « Nouveau lieu »). */
  const poiPlace = (poi: Poi): Place => ({
    name: poi.name,
    // Incontournable : la ligne d'info (rang, description) n'est pas une adresse.
    address: poi.source === 'wikidata' ? null : poi.address,
    type: poi.stepType,
    osmRef: poi.osmRef,
    lat: poi.lat,
    lng: poi.lng,
  });

  async function removeStay() {
    const stayId = editingStayId;
    if (!stayId) return;
    await applyQuietly(() => deleteStay(id, stayId, version()));
    editingStayId = null;
  }

  /** Applique un lot annulable : ses inverses sont calculés sur l'état actuel. */
  async function runCommand(label: string, ops: BatchOp[]) {
    const undo = inverseOps({ steps, days }, ops);
    await apply(() => applyBatch(id, version(), ops));
    history.push({ label, redo: ops, undo });
    syncHistory();
  }

  async function undo() {
    const entry = history.takeUndo();
    syncHistory();
    if (!entry) return;
    try {
      await apply(() => applyBatch(id, version(), entry.undo));
      notice = `Annulé : ${entry.label}`;
    } catch (e) {
      history.restoreUndo(entry);
      notice = e instanceof Error ? e.message : String(e);
    }
    syncHistory();
  }

  async function redo() {
    const entry = history.takeRedo();
    syncHistory();
    if (!entry) return;
    try {
      await apply(() => applyBatch(id, version(), entry.redo));
      notice = `Rétabli : ${entry.label}`;
    } catch (e) {
      history.restoreRedo(entry);
      notice = e instanceof Error ? e.message : String(e);
    }
    syncHistory();
  }

  /** Ctrl+Z / Ctrl+Y (ou Ctrl+Maj+Z), hors des champs de saisie et des fenêtres. */
  function onKeydown(event: KeyboardEvent) {
    if (!canEdit || !(event.ctrlKey || event.metaKey)) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) {
      event.preventDefault();
      undo();
    } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
      event.preventDefault();
      redo();
    }
  }

  async function applyFix(fix: Fix) {
    await runCommand(fix.label, fix.ops);
    reorganizing = false;
  }

  async function saveStep(patch: StepPatch) {
    const stepId = editingStepId;
    if (!stepId) return;
    const name = steps.find((s) => s.id === stepId)?.name ?? 'étape';
    // Lieu déplacé : l'adresse suit la nouvelle position (lieu le plus proche, sinon aucune).
    if (patch.lat !== undefined && patch.lng !== undefined && patch.address === undefined) {
      const place = await reversePlace({ lat: patch.lat, lng: patch.lng }).catch(() => null);
      patch = { ...patch, address: place?.address ?? null };
    }
    await runCommand(`Modifier ${name}`, [{ kind: 'step', id: stepId, patch }]);
    editingStepId = null;
  }

  /** Choix d'une position sur la carte en cours (fenêtre du lieu masquée). */
  let placing = $state<{
    label: string;
    resolve: (point: { lat: number; lng: number } | null) => void;
  } | null>(null);

  /** « Choisir sur la carte » : promesse résolue au clic sur la carte, null si abandon. */
  function pickOnMap(label: string) {
    // Un tracé de zone en cours est abandonné : les clics sur la carte placeront le lieu.
    zoneTool = null;
    return new Promise<{ lat: number; lng: number } | null>((resolve) => {
      placing = { label, resolve };
    });
  }

  function endPlacing(point: { lat: number; lng: number } | null) {
    placing?.resolve(point);
    placing = null;
  }

  // Fenêtre du lieu disparue pendant le choix (lieu supprimé par une autre écriture…) : abandon.
  $effect(() => {
    if (!editingStep && !newPlace && adding?.kind !== 'place' && placing) {
      untrack(() => endPlacing(null));
    }
  });

  /**
   * Clic sur un lieu de la colonne, comme sur la maquette de référence : sélection, zoom sur le
   * lieu et popup (« Modifier » y ouvre l'éditeur). Sans lieu sur la carte, ou en plein écran
   * (carte masquée), l'éditeur s'ouvre directement.
   */
  function openStep(step: Step) {
    if (layout === 'board' || !points.some((p) => p.stepId === step.id)) {
      editingStepId = step.id;
      return;
    }
    selectedKey = step.id;
    focusMap({ kind: 'step', key: step.id });
  }

  function focusMap(target: FocusTarget) {
    mapFocus = { target, seq: (mapFocus?.seq ?? 0) + 1 };
  }

  /**
   * Clic sur un trajet de la colonne : la carte cadre son tracé et ouvre sa popup (« Modifier »
   * y ouvre l'éditeur). Sans tracé affiché, ou en plein écran, l'éditeur s'ouvre directement.
   */
  function openLeg(leg: Leg) {
    const key = legPairKey(leg.fromKey, leg.toKey);
    if (layout === 'board' || !legLines.some((l) => l.key === key)) {
      if (canEdit) editingLegId = leg.id;
      return;
    }
    selectedKey = key;
    focusMap({ kind: 'leg', key });
  }

  /** Clic sur un lieu de la découverte : sélection, zoom sur le lieu et popup. */
  function openPoi(poi: Poi) {
    selectedPoi = poi.id;
    focusMap({ kind: 'poi', id: poi.id });
  }

  /** Clic sur un résultat de « Rechercher » : même geste, zoom sur le lieu et popup. */
  function openPlace(place: Place) {
    selectedPlace = place;
    focusMap({ kind: 'place', place });
  }

  /** Nom d'un point du jour (étape ou séjour), pour le titre de la popup d'un trajet. */
  const pointName = (key: string) => points.find((p) => p.key === key)?.name ?? '?';

  function popupFor(target: PopupTarget) {
    if (target.kind === 'step') {
      // Marqueur « H » : hébergement (séjour), pas une étape.
      const stayId = stayIdOfKey(target.point.key);
      if (stayId !== null) {
        const stay = stays.find((x) => x.id === stayId);
        if (!stay) return null;
        const point = target.point;
        return {
          ...stayPopupContent(stay, canEdit, {
            edit: (sid) => (editingStayId = sid),
            remove: () => (deletingStay = stay),
            info: () => openInfo(stayInfo(stay), { kind: 'step', key: point.key }),
          }),
          weather: () =>
            loadPlaceWeather(
              stay.lat,
              stay.lng,
              days.find((d) => d.id === selectedDay)?.date ?? stay.checkInDate,
            ),
        };
      }
      const step = target.point.stepId
        ? steps.find((x) => x.id === target.point.stepId)
        : undefined;
      if (!step) return null;
      const photo = step.photo ? stepPhotoUrl(id, step.id, step.photo) : null;
      const point = target.point;
      const content = stepPopupContent(
        step,
        days,
        canEdit,
        {
          edit: (stepId) => (editingStepId = stepId),
          remove: askDeleteById,
          info: () =>
            openInfo(stepInfo(step, days, photo, visitOf(step)), { kind: 'step', key: point.key }),
        },
        photo,
      );
      const { lat, lng } = step;
      if (lat === null || lng === null) return content;
      // Météo du jour du lieu (aujourd'hui pour une idée), et qualité de l'air actuelle.
      const date = days.find((d) => d.id === step.dayId)?.date ?? null;
      return { ...content, weather: () => loadPlaceWeather(lat, lng, date) };
    }
    if (target.kind === 'leg') {
      const leg = legs.find((l) => legPairKey(l.fromKey, l.toKey) === target.key);
      return leg
        ? legPopupContent(
            leg,
            pairs.get(leg.fromKey)?.color ?? legColorVar(leg.color ?? 0),
            { from: pointName(leg.fromKey), to: pointName(leg.toKey) },
            dayLabel,
            canEdit,
            { edit: (legId) => (editingLegId = legId), remove: removeLegById },
          )
        : null;
    }
    if (target.kind === 'zone') {
      const zone = zones.find((z) => z.id === target.zoneId);
      return zone
        ? zonePopupContent(zone, canEdit, {
            edit: (zoneId) => (editingZoneId = zoneId),
            reshape: (zoneId) => {
              const z = zones.find((x) => x.id === zoneId);
              if (z) zoneTool = { kind: 'reshape', zoneId, label: z.name, points: z.points };
            },
            remove: (zoneId) => (deletingZone = zones.find((x) => x.id === zoneId) ?? null),
          })
        : null;
    }
    if (target.kind === 'place') {
      const place = target.place;
      const step = place.osmRef ? steps.find((x) => x.osmRef === place.osmRef) : undefined;
      return placePopupContent(place, step !== undefined, canEdit, {
        add: () => fillNewPlace(place),
        addToIdeas: () => addMapPlace(place, null),
        edit: () => step && (editingStepId = step.id),
        remove: () => step && askDelete(step),
        info: () => openInfo(placeInfo(place), { kind: 'place', place }),
      });
    }
    const poi = target.poi;
    const step = stepOfPoi(poi);
    return poiPopupContent(poi, step !== undefined, canEdit, {
      add: () => {
        const input = poiStepInput(poi, null);
        fillNewPlace(poiPlace(poi), {
          wikidata: input.wikidata ?? null,
          openingHours: input.openingHours ?? null,
          notes: input.notes ?? '',
        });
      },
      addToIdeas: () => addPoi(poi, null),
      edit: () => step && (editingStepId = step.id),
      remove: () => step && askDelete(step),
      info: () => openInfo(poiInfo(poi), { kind: 'poi', id: poi.id }),
    });
  }

  /** Bouton « Zone » de la carte : tracé d'une nouvelle zone. */
  function startZone() {
    zoneTool = { kind: 'draw' };
  }

  /**
   * Fin du tracé (la fenêtre « Nouvelle zone » prend le relais) ou de la modification de forme
   * (enregistrée aussitôt) ; null : abandon.
   */
  function endZoneTool(points: LngLat[] | null) {
    const tool = zoneTool;
    zoneTool = null;
    if (!tool || !points) return;
    if (tool.kind === 'draw') {
      newZonePoints = points;
      return;
    }
    // Forme inchangée : rien à écrire (la version du voyage ne bouge pas).
    if (JSON.stringify(points) === JSON.stringify(tool.points)) return;
    // Nouvelle forme affichée tout de suite, jusqu'à la réponse (sinon l'ancienne réapparaît).
    const pending = { zoneId: tool.zoneId, points };
    pendingShape = pending;
    void applyQuietly(() => updateZone(id, tool.zoneId, version(), { points })).finally(() => {
      if (pendingShape === pending) pendingShape = null;
    });
  }

  // Outil de zone interrompu : carte masquée (« Plein écran » sur la timeline), édition impossible.
  $effect(() => {
    if (zoneTool && (!mapVisible || !canEdit)) untrack(() => (zoneTool = null));
  });

  async function createNewZone(values: ZoneValues) {
    const points = newZonePoints;
    if (!points) return;
    await apply(() => createZone(id, version(), { ...values, points }));
    newZonePoints = null;
  }

  async function saveZone(values: ZoneValues) {
    const zoneId = editingZoneId;
    if (!zoneId) return;
    await apply(() => updateZone(id, zoneId, version(), values));
    editingZoneId = null;
  }

  async function confirmDeleteZone() {
    const zone = deletingZone;
    if (!zone) return;
    await apply(() => deleteZone(id, zone.id, version()));
    deletingZone = null;
  }

  function onPopupClose(kind: PopupTarget['kind']) {
    if (kind === 'poi') selectedPoi = null;
    else if (kind === 'place') selectedPlace = null;
    else selectedKey = null;
  }

  function askDeleteById(stepId: string) {
    const step = steps.find((x) => x.id === stepId);
    if (step) askDelete(step);
  }

  function askDelete(step: Step) {
    editingStepId = null;
    const children = steps.filter((s) => s.parentId === step.id).length;
    // Pas encore d'annulation (lot 5) : toute suppression est confirmée.
    if (step.kind === 'group' && children > 0) deletingGroup = step;
    else deletingStep = step;
  }

  async function confirmDeleteStep() {
    const step = deletingStep;
    if (!step) return;
    await apply(() => deleteStep(id, step.id, version()));
    deletingStep = null;
  }

  async function deleteGroup(children: 'keep' | 'delete') {
    const group = deletingGroup;
    if (!group) return;
    await apply(() => deleteStep(id, group.id, version(), children));
    deletingGroup = null;
  }

  /** Frères d'une étape : même jour, même dossier. */
  function siblingsOf(dayId: string | null, parentId: string | null) {
    return steps.filter((s) => s.dayId === dayId && s.parentId === parentId);
  }

  /** Menu contextuel ouvert (clic droit, touche Menu ou Maj+F10 sur un lieu ou un dossier). */
  let contextMenu = $state<{ label: string; point: MenuPoint; entries: MenuEntry[] } | null>(null);

  /**
   * Menu contextuel d'un lieu (jour, dossier, idées, station, marqueur) ou d'un dossier : Modifier,
   * Supprimer, Déplacer vers (annulable), Voir dans Google Maps. Rien à proposer : pas de menu.
   */
  function openContextMenu(step: Step, point: MenuPoint) {
    const entries = stepMenuEntries(step, days, canEdit, {
      edit: (s) => (editingStepId = s.id),
      remove: askDelete,
      moveTo: moveStepTo,
    });
    contextMenu = entries.length > 0 ? { label: step.name, point, entries } : null;
  }

  /** « Déplacer vers » : à la fin du jour visé ou des idées, hors de tout dossier (annulable). */
  function moveStepTo(step: Step, dayId: string | null) {
    runCommand(`Déplacer ${step.name}`, [moveToEndOp(step, dayId, steps)]).catch(
      (e) => (notice = e instanceof Error ? e.message : String(e)),
    );
  }

  /**
   * Menu contextuel commun des résultats de « Rechercher » et d'« Explorer la zone » : Ajouter aux
   * idées, Ajouter à un jour, Voir dans Google Maps ; Supprimer si le lieu est déjà dans le voyage
   * (même règle que sa popup).
   */
  function openPlaceMenu(
    place: {
      name: string;
      lat: number;
      lng: number;
      osmRef: string | null;
      wikidata?: string | null;
    },
    point: MenuPoint,
    addTo: (dayId: string | null) => void,
  ) {
    const step = stepOfPoi({ osmRef: place.osmRef, wikidata: place.wikidata ?? null });
    const entries = placeMenuEntries(place, days, canEdit, step !== undefined, {
      addTo,
      remove: () => step && askDelete(step),
    });
    contextMenu = { label: place.name, point, entries };
  }

  const openPoiMenu = (poi: Poi, point: MenuPoint) =>
    openPlaceMenu(poi, point, (dayId) => void addPoi(poi, dayId));

  const openSearchMenu = (place: Place, point: MenuPoint) =>
    openPlaceMenu(place, point, (dayId) => void addMapPlace(place, dayId));

  /** Clic droit sur le marqueur d'une étape ou d'une idée : même menu que dans la colonne. */
  function openMarkerMenu(point: MapPoint, at: MenuPoint) {
    const step = steps.find((s) => s.id === point.stepId);
    if (step) openContextMenu(step, at);
  }

  function drop(stepId: string, target: DropTarget) {
    endDrag();
    const dayId = target.dayId !== undefined ? target.dayId : selectedDay;
    const position = positionAt(siblingsOf(dayId, target.parentId), target.index, stepId);
    const name = steps.find((s) => s.id === stepId)?.name ?? 'étape';
    runCommand(`Déplacer ${name}`, [
      { kind: 'step', id: stepId, patch: { dayId, parentId: target.parentId, position } },
    ]).catch((e) => (notice = e instanceof Error ? e.message : String(e)));
  }

  /** Dépôt sur l'onglet d'un jour : à la fin de ce jour. */
  function dropOnDay(stepId: string, dayId: string) {
    drop(stepId, { dayId, parentId: null, index: siblingsOf(dayId, null).length });
  }

  /** Clic droit sur la carte : lieu le plus proche (Photon), montré dans une popup avant l'ajout. */
  async function findPlaceAt(point: { lat: number; lng: number }): Promise<Place> {
    return placeAtPoint(await reversePlace(point).catch(() => null), point);
  }

  /** Lieu du clic droit ajouté au jour affiché ou aux idées (`dayId` null). */
  async function addMapPlace(place: Place, dayId: string | null) {
    await applyQuietly(() =>
      createStep(id, version(), {
        dayId,
        type: place.type,
        name: place.name,
        lat: place.lat,
        lng: place.lng,
        address: place.address,
        osmRef: place.osmRef,
      }),
    );
  }

  function pickPoint(point: MapPoint) {
    highlighted = point.key;
    document
      .querySelector(`[data-step-id="${point.stepId}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /** Lieux de la zone visible pour les catégories cochées (jamais automatique au déplacement). */
  async function searchPois() {
    const view = mapView;
    const categories = poiCategories;
    if (!view || view.zoom < POI_MIN_ZOOM || categories.length === 0) return;
    const request = ++poiRequest;
    poiStatus = 'loading';
    poiError = null;
    try {
      const found = await explorePois(view, categories);
      // Une réponse plus ancienne qu'une recherche relancée entre-temps est ignorée.
      if (request !== poiRequest) return;
      pois = found;
      searchedView = view;
      poiStatus = 'ready';
    } catch (e) {
      if (request !== poiRequest) return;
      poiStatus = 'error';
      poiError = e instanceof Error ? e.message : String(e);
    }
  }

  /** Plus aucune catégorie : plus de lieux, et une recherche en cours est ignorée. */
  function clearPois() {
    poiRequest++;
    pois = [];
    poiStatus = 'idle';
  }

  /** Incontournables autour du centre de la carte (jamais automatique au déplacement). */
  async function searchTop() {
    const view = mapView;
    const scope = topScope;
    if (!view || !scope) return;
    const request = ++topRequest;
    topStatus = 'loading';
    topError = null;
    try {
      const found = await topPlaces(bboxCenter(view.bbox), scope);
      if (request !== topRequest) return;
      topResult = found;
      topView = view;
      topStatus = 'ready';
    } catch (e) {
      if (request !== topRequest) return;
      topStatus = 'error';
      topError = e instanceof Error ? e.message : String(e);
    }
  }

  /** Pastille « Incontournables » et choix de la portée ; null : retour aux catégories. */
  function setTopScope(scope: TopScope | null) {
    topScope = scope;
    selectedPoi = null;
    if (scope) {
      void searchTop();
      return;
    }
    topRequest++;
    topResult = null;
    topStatus = 'idle';
  }

  function toggleCategory(category: PoiCategory) {
    // Une catégorie choisie quitte les incontournables.
    if (topScope) {
      setTopScope(null);
      if (poiCategories.includes(category)) return;
    }
    poiCategories = poiCategories.includes(category)
      ? poiCategories.filter((c) => c !== category)
      : [...poiCategories, category];
    if (poiCategories.length === 0) {
      clearPois();
      return;
    }
    // Catégorie retirée : filtrage local ; ajoutée : nouvelle recherche.
    pois = pois.filter((p) => poiCategories.includes(p.category));
    if (poiCategories.includes(category)) searchPois();
  }

  /** « Tous » de l'explorateur : toutes les catégories en une seule recherche, ou aucune. */
  function setCategories(list: PoiCategory[]) {
    if (topScope) setTopScope(null);
    poiCategories = list;
    if (list.length === 0) {
      clearPois();
      return;
    }
    searchPois();
  }

  /** Lieu de la découverte ajouté au jour visé ou aux idées (`dayId` null). */
  async function addPoi(poi: Poi, dayId: string | null) {
    await applyQuietly(() => createStep(id, version(), poiStepInput(poi, dayId)));
  }

  /** Lieu de la découverte cliqué sur la carte (la carte ouvre sa popup) : sélection dans la liste. */
  function pickPoi(poi: Poi) {
    selectedPoi = poi.id;
    document
      .querySelector(`[data-poi-id="${CSS.escape(poi.id)}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /** Outil « Explorer la zone » ou « Rechercher » : ouvre son panneau, ou revient au jour. */
  function toggleSidePanel(panel: 'explore' | 'search') {
    sidePanel = sidePanel === panel ? null : panel;
    selectedPoi = null;
    hoveredPoi = null;
    selectedPlace = null;
  }

  async function addLeg(
    pair: DayPair,
    input: { mode: LegMode; distanceM?: number; durationMin?: number },
  ) {
    try {
      await apply(() =>
        createLeg(id, version(), { fromKey: pair.fromKey, toKey: pair.toKey, ...input }),
      );
      removedLegs = removedLegs.filter(
        (l) => !(l.fromKey === pair.fromKey || l.toKey === pair.toKey),
      );
    } catch (e) {
      // Aucun itinéraire : saisie manuelle proposée.
      if (e instanceof ApiError && e.code === 'no_route') manualLeg = { pair, mode: input.mode };
      else notice = e instanceof Error ? e.message : String(e);
    }
  }

  async function saveLeg(patch: LegPatch) {
    const legId = editingLegId;
    if (!legId) return;
    await apply(() => updateLeg(id, legId, version(), patch));
    editingLegId = null;
  }

  async function recomputeLeg() {
    const legId = editingLegId;
    if (!legId) return;
    await apply(() =>
      updateLeg(id, legId, version(), { distanceM: null, durationMin: null, recompute: true }),
    );
    editingLegId = null;
  }

  async function removeLeg() {
    const legId = editingLegId;
    if (!legId) return;
    editingLegId = null;
    await removeLegById(legId);
  }

  async function removeLegById(legId: string) {
    await applyQuietly(() => deleteLeg(id, legId, version()));
    removedLegs = removedLegs.filter((l) => l.id !== legId);
  }

  async function saveManualLeg(patch: LegPatch) {
    const pending = manualLeg;
    if (!pending || patch.durationMin == null) return;
    await apply(() =>
      createLeg(id, version(), {
        fromKey: pending.pair.fromKey,
        toKey: pending.pair.toKey,
        mode: patch.mode ?? pending.mode,
        durationMin: patch.durationMin ?? undefined,
        distanceM: patch.distanceM ?? undefined,
        color: patch.color ?? undefined,
      }),
    );
    manualLeg = null;
  }

  async function openOffline() {
    offlineOpen = true;
    offlineError = null;
    prepared = await offlineStore.getPrepared(id).catch(() => null);
    const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
    usedBytes = estimate?.usage ?? null;
  }

  /**
   * Précharge la carte de la zone du voyage (le service worker met les tuiles en cache) et garde
   * l'instantané. Ne se lance que sur action de l'utilisateur, avec 4 requêtes au plus en parallèle.
   */
  async function prepareOffline() {
    const plan = offlinePlan;
    if (!plan || !snapshot) return;
    offlineError = null;
    offlineProgress = { done: 0, total: plan.tiles.length };
    try {
      await navigator.storage?.persist?.().catch(() => false);
      const { template, style } = await resolveTileTemplate(PLAN_STYLE_URL);
      const tileUrls = template ? plan.tiles.map((t) => tileUrl(template, t)) : [];
      const extras = glyphUrls(style);
      const sprite = (style as { sprite?: string }).sprite;
      if (typeof sprite === 'string') {
        extras.push(...['.json', '.png', '@2x.json', '@2x.png'].map((ext) => `${sprite}${ext}`));
      }
      const urls = [...tileUrls, ...extras];
      offlineProgress = { done: 0, total: urls.length };
      await prefetchAll(urls, {
        onProgress: (done, total) => (offlineProgress = { done, total }),
      });
      await offlineStore.saveTrip(id, $state.snapshot(snapshot));
      await offlineStore.markPrepared(id, {
        tileUrls,
        bytes: plan.tiles.length * 25_000,
      });
      prepared = await offlineStore.getPrepared(id);
      const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
      usedBytes = estimate?.usage ?? usedBytes;
    } catch (e) {
      offlineError = e instanceof Error ? e.message : String(e);
    } finally {
      offlineProgress = null;
    }
  }

  /** Oublie la préparation hors ligne : tuiles propres à ce voyage retirées du cache. */
  async function releaseOffline() {
    const urls = await offlineStore.removePrepared(id);
    const cache = await caches?.open(TILE_CACHE).catch(() => undefined);
    if (cache) await Promise.all(urls.map((url) => cache.delete(url)));
    prepared = null;
    const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
    usedBytes = estimate?.usage ?? null;
  }

  function editStay(item: StayItem) {
    if (canEdit) editingStayId = item.stay.id;
  }

  // Jours et actions sur la ligne de l'en-tête de l'application, le temps de la page ; la roue
  // crantée de l'en-tête ouvre les paramètres du voyage pour qui peut le modifier.
  $effect(() => {
    pageHeader.content = headerContent;
    pageHeader.settings = canEdit ? () => (editing = true) : null;
    return () => {
      pageHeader.content = null;
      pageHeader.settings = null;
    };
  });

  // Liste déroulante de l'en-tête à jour (nom, dates) : depuis chaque nouvel état du voyage.
  $effect(() => {
    if (!snapshot) return;
    const summary = summaryFromSnapshot(snapshot);
    untrack(() => upsertTrip(summary));
  });
</script>

<svelte:window onkeydown={onKeydown} />

<svelte:head>
  <title>{trip ? `${trip.name} · MyTrips` : 'Voyage · MyTrips'}</title>
</svelte:head>

{#snippet legAfter(key: string)}
  {@const pair = pairs.get(key)}
  {#if pair}
    <LegTile
      {pair}
      leg={pair.leg}
      color={pair.color}
      {canEdit}
      highlighted={(highlighted ?? selectedKey) === `${pair.fromKey}>${pair.toKey}`}
      suggestion={pair.leg ? null : suggestionFor(pair, removedLegs)}
      onCreate={(input) => addLeg(pair, input)}
      onEdit={openLeg}
      onHover={(k) => (highlighted = k)}
    />
  {/if}
{/snippet}

<!-- Jours et actions du voyage, sur la ligne de l'en-tête de l'application (layout), après le
     choix du voyage. -->
{#snippet headerContent()}
  {#if snapshot && trip}
    <div class="days">
      <DayTabs
        days={snapshot.days}
        selected={selectedDay}
        onSelect={(d) => (selectedDay = d)}
        onDropStep={canEdit ? dropOnDay : undefined}
        {alerts}
        period={formatPeriod(trip.startDate, trip.endDate)}
      />
    </div>
    {#if snapshot.role === 'viewer'}
      <span class="chip readonly">Lecture seule</span>
    {/if}
    <div class="tools">
      <LayoutSwitch value={layout} onChange={changeLayout} />
      {#if canEdit}
        <button
          type="button"
          class="icon-btn"
          aria-label="Annuler"
          title="Annuler (Ctrl+Z)"
          disabled={!canUndo}
          onclick={undo}><Undo2 size={18} /></button
        >
        <button
          type="button"
          class="icon-btn"
          aria-label="Rétablir"
          title="Rétablir (Ctrl+Y)"
          disabled={!canRedo}
          onclick={redo}><Redo2 size={18} /></button
        >
      {/if}
      {#if isOwner}
        <button
          type="button"
          class="icon-btn"
          aria-label="Partager"
          title="Partager"
          onclick={() => (sharing = true)}><Share2 size={18} /></button
        >
      {/if}
    </div>
  {/if}
{/snippet}

{#if status === 'loading'}
  <p class="state">Chargement du voyage…</p>
{:else if status === 'not_found'}
  <div class="state">
    <h1>Voyage introuvable</h1>
    <p>Ce voyage n’existe pas, ou il n’est pas partagé avec vous.</p>
    <a class="btn btn-soft" href={resolve('/')}>Retour aux voyages</a>
  </div>
{:else if status === 'error'}
  <div class="state">
    <p class="form-error" role="alert">{loadError}</p>
  </div>
{:else if snapshot && trip}
  <div class="trip">
    <!-- Le nom du voyage est affiché par la liste déroulante de l'en-tête. -->
    <h1 class="visually-hidden">{trip.name}</h1>
    {#if !online || notice}
      <div class="trip-banners">
        {#if !online}
          <OfflineBanner {savedAt} />
        {/if}
        {#if notice}
          <p class="notice" role="status">{notice}</p>
        {/if}
      </div>
    {/if}

    {#snippet sidePanelContent()}
      <div class="block">
        {#if sidePanel === 'search'}
          <SearchPanel
            {search}
            {addedRefs}
            selected={selectedPlace}
            onSelect={openPlace}
            onContextMenu={openSearchMenu}
            onBack={() => toggleSidePanel('search')}
          />
        {:else}
          <ExplorePanel
            categories={poiCategories}
            pois={shownPois}
            status={topScope ? topStatus : poiStatus}
            error={topScope ? topError : poiError}
            {zoomTooLow}
            stale={topScope ? topStale : poiStale}
            {addedRefs}
            selectedId={selectedPoi}
            onToggleCategory={toggleCategory}
            onSetCategories={setCategories}
            onSearch={topScope ? searchTop : searchPois}
            top={{ scope: topScope, area: topResult?.area ?? null }}
            onTopScope={setTopScope}
            onSelect={openPoi}
            onContextMenu={openPoiMenu}
            onBack={() => toggleSidePanel('explore')}
            loadAbout={(query) => placeAbout(query)}
          />
        {/if}
      </div>
    {/snippet}

    {#snippet dayHead(d: Day)}
      {@const summary = schedules.get(d.id)?.summary}
      {@const openingCounts = dayViews.find((v) => v.day.id === d.id)?.openingCounts}
      <div class="dayhead">
        <div class="day-head">
          <div class="day-title">
            <h2>{dayTitle(d.date)}</h2>
          </div>
          <p class="hours">{dayHoursLabel(d.dayStart ?? trip.dayStart, d.dayEnd ?? trip.dayEnd)}</p>
        </div>
        {#if summary}
          <DaySummary
            {summary}
            {canEdit}
            opening={openingCounts}
            onReorganize={() => {
              selectedDay = d.id;
              reorganizing = true;
            }}
          >
            {#snippet aside()}
              <DensitySwitch value={density} onChange={changeDensity}>
                <!-- Outils du jour dans l'encart : Google My Maps, puis nouveau dossier. -->
                <MyMapsMenu
                  buttonClass="tool"
                  iconSize={14}
                  onImport={canEdit
                    ? () => {
                        selectedDay = d.id;
                        adding = { kind: 'import', dayId: d.id };
                      }
                    : undefined}
                  onExport={() => (exporting = { dayId: d.id })}
                />
                {#if canEdit}
                  <button
                    type="button"
                    class="tool"
                    aria-label="Nouveau dossier"
                    title="Nouveau dossier"
                    onclick={() => {
                      selectedDay = d.id;
                      adding = { kind: 'group', dayId: d.id };
                    }}><FolderPlus size={14} aria-hidden="true" /></button
                  >
                {/if}
              </DensitySwitch>
            {/snippet}
          </DaySummary>
        {/if}
        {#if d.notes}
          <p class="notes">{d.notes}</p>
        {/if}
      </div>
    {/snippet}

    {#snippet allDays()}
      <div class="block">
        <h2>Tout le voyage</h2>
        <ol class="day-list">
          {#each days as d, i (d.id)}
            {@const count = steps.filter((s) => s.dayId === d.id && s.kind === 'step').length}
            <li>
              <button type="button" onclick={() => (selectedDay = d.id)}>
                <b>J{i + 1}</b>
                <span class="grow">{dayTitle(d.date)}</span>
                <span class="count">{plural(count, 'étape')}</span>
              </button>
            </li>
          {/each}
        </ol>
      </div>
    {/snippet}

    {#snippet ideasBlock()}
      <div class="block">
        <IdeasPanel
          {ideas}
          {canEdit}
          highlighted={highlighted ?? selectedKey}
          onAddGroup={() => (adding = { kind: 'group', dayId: null })}
          onImport={() => (adding = { kind: 'import', dayId: null })}
          onExport={() => (exporting = { dayId: null })}
          onEdit={openStep}
          onContextMenu={openContextMenu}
          onDrop={drop}
        />
      </div>
    {/snippet}

    {#snippet tripMap()}
      <TripMap
        {points}
        highlighted={highlighted ?? selectedKey}
        fitKey={selectedDay ?? 'all'}
        onHover={(k) => (highlighted = k)}
        onPick={pickPoint}
        onMarkerContextMenu={openMarkerMenu}
        {popupFor}
        focus={mapFocus}
        {onPopupClose}
        findPlaceAt={canEdit ? findPlaceAt : undefined}
        onViewChange={(v) => (mapView = v)}
        pois={exploring ? shownPois : []}
        {hoveredPoi}
        onPickPoi={pickPoi}
        onHoverPoi={(poiId) => (hoveredPoi = poiId)}
        findBasemapPois={online ? findBasemapPois : undefined}
        {exploring}
        onToggleExplore={online ? () => toggleSidePanel('explore') : undefined}
        searching={sidePanel === 'search'}
        onToggleSearch={online ? () => toggleSidePanel('search') : undefined}
        onOffline={online ? openOffline : undefined}
        onAddPlace={canEdit ? openNewPlace : undefined}
        lines={legLines}
        placing={placing
          ? { label: placing.label, onPlace: endPlacing, onCancel: () => endPlacing(null) }
          : null}
        zones={mapZones}
        onAddZone={canEdit ? startZone : undefined}
        {zoneTool}
        onZoneToolEnd={endZoneTool}
      />
    {/snippet}

    <!-- Deux affichages de la journée (lib/layout.ts) : mêmes données, mêmes actions. -->
    <div class="body">
      {#if layout === 'list'}
        <SplitPane>
          {#snippet left()}
            <section class="panel">
              {#if sidePanel}
                {@render sidePanelContent()}
              {:else}
                {#if day}
                  {@render dayHead(day)}
                  <div class="block">
                    <div
                      data-testid="day-timeline"
                      role="presentation"
                      ondragover={onFileDragOver}
                      ondrop={onFileDrop}
                    >
                      <Timeline
                        {items}
                        {labels}
                        {canEdit}
                        highlighted={highlighted ?? selectedKey}
                        onEdit={openStep}
                        onEditStay={editStay}
                        onContextMenu={openContextMenu}
                        onDrop={drop}
                        after={legAfter}
                        {times}
                        opening={dayView?.opening}
                        onMoveToDay={moveStepTo}
                        dense={density === 'compact'}
                      />
                    </div>
                  </div>
                {:else}
                  {@render allDays()}
                {/if}
                {@render ideasBlock()}
              {/if}
            </section>
          {/snippet}
          {#snippet right()}
            {@render tripMap()}
          {/snippet}
        </SplitPane>
      {:else}
        <div class="board-layout">
          <div class="board-bar">
            <div class="seg" role="group" aria-label="Plein écran">
              <button
                type="button"
                aria-pressed={boardMode === 'map'}
                onclick={() => (boardMode = 'map')}>Carte</button
              >
              <button
                type="button"
                aria-pressed={boardMode === 'timeline'}
                onclick={() => (boardMode = 'timeline')}>Timeline</button
              >
            </div>
          </div>
          {#if boardMode === 'map'}
            <div class="board-map" class:with-panel={sidePanel !== null}>
              {@render tripMap()}
              {#if sidePanel}
                <aside class="board-explore">{@render sidePanelContent()}</aside>
              {/if}
            </div>
          {:else}
            <div class="board-columns" data-testid="board">
              {#each dayViews as v (v.day.id)}
                <section class="board-col" aria-label={`J${v.index + 1}`}>
                  <p class="board-day">J{v.index + 1}</p>
                  {@render dayHead(v.day)}
                  <div class="block">
                    <div
                      data-testid="day-timeline"
                      role="presentation"
                      ondragover={onFileDragOver}
                      ondrop={(e) => {
                        selectedDay = v.day.id;
                        onFileDrop(e);
                      }}
                    >
                      <Timeline
                        items={v.items}
                        labels={v.labels}
                        {canEdit}
                        {highlighted}
                        onEdit={(s) => (editingStepId = s.id)}
                        onEditStay={editStay}
                        onContextMenu={openContextMenu}
                        onDrop={(id, target) => drop(id, { ...target, dayId: v.day.id })}
                        after={legAfter}
                        times={v.times}
                        opening={v.opening}
                        onMoveToDay={moveStepTo}
                        dense={density === 'compact'}
                      />
                    </div>
                  </div>
                </section>
              {/each}
              <section class="board-col board-ideas" aria-label="Idées du voyage">
                {@render ideasBlock()}
              </section>
            </div>
          {/if}
        </div>
      {/if}
    </div>
  </div>

  {#if editing}
    <TripFormDialog
      initial={{ name: trip.name, startDate: trip.startDate, endDate: trip.endDate }}
      illustration={trip.illustration}
      places={snapshot ? summaryFromSnapshot(snapshot).places : []}
      onSubmit={(values) => saveTrip(values)}
      onClose={() => (editing = false)}
      onDelete={isOwner
        ? () => {
            editing = false;
            deletingTrip = true;
          }
        : undefined}
    />
  {/if}

  {#if deletingTrip}
    <ConfirmDialog
      title="Supprimer le voyage ?"
      message={`« ${trip.name} » et tous ses jours seront supprimés. Cette action est définitive.`}
      confirmLabel="Supprimer définitivement"
      onConfirm={confirmDeleteTrip}
      onCancel={() => (deletingTrip = false)}
    />
  {/if}

  {#if pendingPeriod}
    {@const pending = pendingPeriod}
    <ConfirmDialog
      title="Supprimer des jours ?"
      message={`La nouvelle période retire ${plural(pending.dates.length, 'jour')} non vide${pending.dates.length > 1 ? 's' : ''} (${pending.dates.map(dayTitle).join(', ')}). Leurs étapes passeront dans les idées ; leurs notes seront perdues.`}
      confirmLabel="Supprimer ces jours"
      onConfirm={() => saveTrip(pending.values, true)}
      onCancel={() => (pendingPeriod = null)}
    />
  {/if}

  {#if sharing}
    <ShareDialog
      members={snapshot.members}
      onInvite={inviteMember}
      onRoleChange={changeMemberRole}
      onRemove={removeMember}
      onClose={() => (sharing = false)}
    />
  {/if}

  {#if adding?.kind === 'place'}
    <NewPlaceDialog
      locate={findPlaceAt}
      onPickOnMap={mapVisible ? () => pickOnMap('le nouveau lieu') : undefined}
      onChoose={chooseNewPlace}
      onClose={() => (adding = null)}
    />
  {/if}

  {#if newPlace}
    {@const draft = placeDraft(newPlace)}
    <StepEditor
      step={draft}
      days={snapshot.days}
      mode="create"
      stayDate={day?.date ?? trip.startDate}
      onCreate={createNewPlace}
      onPickOnMap={mapVisible ? () => pickOnMap(draft.name) : undefined}
      onClose={() => (newPlace = null)}
    />
  {/if}

  {#if adding?.kind === 'group'}
    <GroupDialog onSave={addGroup} onClose={() => (adding = null)} />
  {/if}

  {#if adding?.kind === 'import' && (adding.dayId === null || importDay)}
    <ImportMyMapsDialog
      groups={importGroups}
      day={importDay ? { id: importDay.id, label: dayTitle(importDay.date) } : undefined}
      onImport={importMyMaps}
      onClose={() => (adding = null)}
    />
  {/if}

  {#if exportTarget}
    <ExportMyMapsDialog
      subtitle={exportTarget.subtitle}
      fileName={exportTarget.fileName}
      withLegs={exportTarget.view !== null && exportTarget.view !== undefined}
      onExport={exportMyMaps}
      onClose={() => (exporting = null)}
    />
  {/if}

  {#if editingStay}
    <StayDialog
      stay={editingStay}
      {search}
      onSave={saveStay}
      onDelete={removeStay}
      onClose={() => (editingStayId = null)}
    />
  {/if}

  {#if editingStep?.kind === 'group'}
    <GroupDialog group={editingStep} onSave={saveGroup} onClose={() => (editingStepId = null)} />
  {:else if editingStep}
    <StepEditor
      step={editingStep}
      days={snapshot.days}
      onSave={saveStep}
      onPickOnMap={layout === 'board' ? undefined : () => pickOnMap(editingStep.name)}
      onDelete={() => askDelete(editingStep)}
      onImportGpx={importGpx}
      onRemoveGpx={removeGpx}
      photoUrl={editingStep.photo ? stepPhotoUrl(id, editingStep.id, editingStep.photo) : null}
      onUploadPhoto={uploadPhoto}
      onRemovePhoto={removePhoto}
      visit={editingVisit}
      onClose={() => (editingStepId = null)}
    />
  {/if}

  {#if editingLeg}
    <LegEditor
      leg={editingLeg}
      autoColor={pairs.get(editingLeg.fromKey)?.autoColor ?? 0}
      onSave={saveLeg}
      onRecompute={recomputeLeg}
      onDelete={removeLeg}
      onClose={() => (editingLegId = null)}
    />
  {/if}

  {#if manualLeg}
    {@const pending = manualLeg}
    <LegEditor
      isNew
      autoColor={newLegAutoColor(pairs, pending.pair.fromKey)}
      message="Aucun itinéraire trouvé : indiquez la durée (et la distance si vous la connaissez)."
      leg={{
        id: '',
        fromKey: pending.pair.fromKey,
        toKey: pending.pair.toKey,
        mode: pending.mode,
        distanceM: null,
        durationMin: 60,
        distanceSource: 'manual',
        durationSource: 'manual',
        geometry: null,
        summary: null,
        departAt: null,
        bookingRef: null,
        color: null,
        notes: '',
        computedAt: null,
      }}
      onSave={saveManualLeg}
      onRecompute={async () => {}}
      onDelete={() => {}}
      onClose={() => (manualLeg = null)}
    />
  {/if}

  {#if offlineOpen && offlinePlan}
    <OfflineDialog
      tileCount={offlinePlan.tiles.length}
      reduced={offlinePlan.reduced}
      {prepared}
      {usedBytes}
      progress={offlineProgress}
      error={offlineError}
      onPrepare={prepareOffline}
      onRelease={releaseOffline}
      onClose={() => (offlineOpen = false)}
    />
  {/if}

  {#if reorganizing}
    <ReorganizePanel {fixes} onApply={applyFix} onClose={() => (reorganizing = false)} />
  {/if}

  {#if deletingStep}
    <ConfirmDialog
      title={deletingStep.kind === 'group' ? 'Supprimer le dossier ?' : 'Supprimer l’étape ?'}
      message={`« ${deletingStep.name} » sera supprimé${deletingStep.kind === 'group' ? '' : 'e'}, avec ses notes et sa réservation.`}
      confirmLabel="Supprimer"
      onConfirm={confirmDeleteStep}
      onCancel={() => (deletingStep = null)}
    />
  {/if}

  {#if deletingStay}
    <ConfirmDialog
      title="Supprimer l’hébergement ?"
      message={`« ${deletingStay.name} » sera supprimé, avec ses dates et sa réservation.`}
      confirmLabel="Supprimer"
      onConfirm={confirmDeleteStay}
      onCancel={() => (deletingStay = null)}
    />
  {/if}

  {#if info}
    <PlaceInfoDialog
      subject={info.subject}
      loadAbout={online ? placeAbout : undefined}
      loadForecast={online ? loadPlaceForecast : undefined}
      onCenter={info.center ? centerOnInfo : undefined}
      onClose={() => (info = null)}
    />
  {/if}

  {#if newZonePoints}
    <ZoneDialog onSave={createNewZone} onClose={() => (newZonePoints = null)} />
  {/if}

  {#if editingZone}
    <ZoneDialog zone={editingZone} onSave={saveZone} onClose={() => (editingZoneId = null)} />
  {/if}

  {#if deletingZone}
    <ConfirmDialog
      title="Supprimer la zone ?"
      message={`La zone « ${deletingZone.name} » sera supprimée de la carte.`}
      confirmLabel="Supprimer"
      onConfirm={confirmDeleteZone}
      onCancel={() => (deletingZone = null)}
    />
  {/if}

  {#if contextMenu}
    <!-- Recréé à chaque ouverture : un nouveau clic droit le replace au pointeur. -->
    {#key contextMenu}
      <ContextMenu
        x={contextMenu.point.x}
        y={contextMenu.point.y}
        label={contextMenu.label}
        entries={contextMenu.entries}
        onClose={() => (contextMenu = null)}
      />
    {/key}
  {/if}

  {#if deletingGroup}
    <DeleteGroupDialog
      name={deletingGroup.name}
      childCount={steps.filter((s) => s.parentId === deletingGroup?.id).length}
      onConfirm={deleteGroup}
      onCancel={() => (deletingGroup = null)}
    />
  {/if}
{/if}

<style>
  .state {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
    max-width: 640px;
    margin: 0 auto;
    padding: var(--space-8) var(--space-6);
    color: var(--muted);
  }

  .state h1 {
    color: var(--fg);
  }

  .trip {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  /* Bandeaux (hors ligne, conflit) sous l'en-tête de l'application. */
  .trip-banners {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2) 14px;
    background: var(--surface);
    border-bottom: 1px solid var(--line);
  }

  /* Jours sur la ligne de l'en-tête : ils prennent la place restante et défilent. */
  .days {
    display: flex;
    flex: 1;
    min-width: 0;
  }

  .readonly {
    flex: none;
    background: var(--warn-soft);
    color: var(--warn);
  }

  .tools {
    display: flex;
    flex: none;
    align-items: center;
    gap: 2px;
    /* Sur la ligne du profil quand les jours passent dessous (tablette). */
    margin-left: auto;
  }

  /* Tablette : les jours passent sur une seconde ligne de l'en-tête, sur toute la largeur. */
  @media (max-width: 1024px) {
    .days {
      order: 1;
      flex-basis: 100%;
    }
  }

  .notice {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--warn-soft);
    color: var(--warn);
    font-size: 13px;
    font-weight: 600;
  }

  .body {
    flex: 1;
    min-height: 0;
  }

  /* Panneau gauche façon maquette : en-tête du jour séparé par un filet, puis la timeline. */
  .panel {
    display: flex;
    flex-direction: column;
    min-height: 100%;
    background: var(--surface);
  }

  .panel h2 {
    font-size: 16px;
    font-weight: 700;
  }

  .dayhead {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) 14px;
    border-bottom: 1px solid var(--line);
  }

  /* Timeline compacte : espacements resserrés entre les blocs de la colonne. */
  .block {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2) 14px;
  }

  .day-title {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .day-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-1) var(--space-3);
  }

  .hours {
    margin: 0;
    font-family: var(--font-mono);
    font-size: 11.5px;
    color: var(--muted);
  }

  .notes {
    margin: 0;
    font-size: 13px;
    white-space: pre-wrap;
  }

  /* Plein écran : carte ou colonnes de jours sur toute la surface. */
  .board-layout {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .board-bar {
    display: flex;
    justify-content: center;
    padding: var(--space-2);
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }

  .seg {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .seg button {
    padding: var(--space-1) var(--space-4);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    font: 600 13px var(--font-display);
    cursor: pointer;
  }

  .seg button[aria-pressed='true'] {
    background: var(--surface);
    color: var(--fg);
    box-shadow: var(--shadow-card);
  }

  .board-map {
    --side-panel-width: 380px;
    position: relative;
    flex: 1;
    min-height: 0;
  }

  /* Le panneau recouvre le bord gauche de la carte : ses outils se décalent (TripMap). */
  .board-map.with-panel {
    --map-tools-inset: var(--side-panel-width);
  }

  .board-explore {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: var(--side-panel-width);
    overflow: auto;
    background: var(--surface);
    box-shadow: var(--shadow-float);
  }

  .board-columns {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(340px, 1fr);
    overflow-x: auto;
    background: var(--bg);
  }

  .board-col {
    min-width: 0;
    overflow-y: auto;
    border-right: 1px solid var(--line);
    background: var(--surface);
  }

  .board-day {
    margin: var(--space-3) 14px 0;
    font: 800 13px var(--font-display);
    color: var(--accent-strong);
  }

  .board-ideas {
    background: var(--bg);
  }

  .day-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .day-list button {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    padding: var(--space-3) var(--space-4);
    border: 0;
    border-radius: var(--radius-md);
    background: var(--bg);
    color: var(--fg);
    text-align: left;
    cursor: pointer;
  }

  .day-list b {
    font-family: var(--font-display);
    color: var(--accent-strong);
  }

  .grow {
    flex: 1;
  }

  .count {
    font-size: 12px;
    color: var(--muted);
  }
</style>
