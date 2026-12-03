<script lang="ts">
  import 'maplibre-gl/dist/maplibre-gl.css';
  import { mount, onMount, unmount, untrack } from 'svelte';
  import {
    STEP_TYPE_INFO,
    STEP_TYPES,
    type Bbox,
    type Place,
    type Poi,
    type StepType,
    type Zone,
    ZONE_MAX_POINTS,
  } from '@mytrips/core';
  import Compass from 'lucide-svelte/icons/compass';
  import MapPin from 'lucide-svelte/icons/map-pin';
  import Pentagon from 'lucide-svelte/icons/pentagon';
  import Search from 'lucide-svelte/icons/search';
  import type { Map as MapLibreMap, Marker, Popup } from 'maplibre-gl';
  import type { MapView } from '#lib/api.ts';
  import type { LegLine } from '#lib/legs/legs.ts';
  import type { MapPoint } from '#lib/map/points.ts';
  import type { FocusTarget, MapPopupContent, PopupTarget } from '#lib/map/popups.ts';
  import BasemapPicker from './BasemapPicker.svelte';
  import MapPopup from './MapPopup.svelte';
  import { BASEMAP_POI_TOLERANCE_PX, basemapPoisClickable } from '#lib/map/basemapPois.ts';
  import {
    closestPoiId,
    POI_HIT_TOLERANCE_PX,
    POI_ICON_LAYER,
    POI_LAYER,
    POI_SOURCE,
    poiFeatureCollection,
    poiIconId,
    poiIconLayer,
    poiLayer,
  } from '#lib/map/pois.ts';
  import { loadStepIconImage, POI_ICON_PIXEL_RATIO, stepIconSvg } from '#lib/map/poiIcons.ts';
  import {
    OVERLAY_IDS,
    fetchRadarFrame,
    missingImageResolver,
    overlayBeforeId,
    overlayLayer,
    overlaySource,
    styleFor,
    transformFor,
    type MapStyleId,
    type OverlayId,
    type RadarFrame,
  } from '#lib/map/styles.ts';
  import {
    addDrawPoint,
    closesRing,
    DRAFT_MIDPOINT_LAYER,
    DRAFT_SOURCE,
    DRAFT_VERTEX_LAYER,
    draftFeatureCollection,
    draftLayers,
    insertVertex,
    moveVertex,
    removeVertex,
    VERTEX_TOLERANCE_PX,
    ZONE_FILL_LAYER,
    ZONE_SOURCE,
    zoneFeatureCollection,
    zoneLayers,
    type LngLat,
    type ZoneTool,
  } from '#lib/map/zones.ts';

  interface Props {
    points?: MapPoint[];
    /** Clé de l'élément survolé (timeline ou carte). */
    highlighted?: string | null;
    /** Change quand la vue doit se recadrer sur les points (changement de jour…). */
    fitKey?: string;
    onHover?: (key: string | null) => void;
    onPick?: (point: MapPoint) => void;
    /**
     * Clic droit sur le marqueur d'une étape ou d'une idée : menu contextuel du lieu (à la place de
     * la popup du lieu le plus proche). Rien sur un séjour.
     */
    onMarkerContextMenu?: (point: MapPoint, at: { x: number; y: number }) => void;
    /**
     * Clic droit : lieu sous le clic (géocodage inverse, jamais en échec), montré dans la même
     * popup qu'un lieu découvert ; absent en lecture seule.
     */
    findPlaceAt?: (point: { lat: number; lng: number }) => Promise<Place>;
    /** Zone visible et zoom, au chargement puis après chaque déplacement. */
    onViewChange?: (view: MapView) => void;
    /** Lieux de la découverte (marqueurs atténués, distincts des étapes). */
    pois?: Poi[];
    /** Lieu survolé sur la carte (la liste ne met plus les pastilles en évidence). */
    hoveredPoi?: string | null;
    onPickPoi?: (poi: Poi) => void;
    onHoverPoi?: (id: string | null) => void;
    /**
     * Lieux sous un clic sur le fond « Plan OSM France » (ses tuiles sont des images) : la popup
     * du plus proche s'ouvre, comme pour un lieu de la découverte. Absent : rien.
     */
    findBasemapPois?: (area: Bbox, zoom: number) => Promise<Poi[]>;
    /** Mode « Explorer » ; le bouton n'apparaît que si `onToggleExplore` est fourni. */
    exploring?: boolean;
    onToggleExplore?: () => void;
    /** Panneau « Rechercher » ouvert ; le bouton n'apparaît que si `onToggleSearch` est fourni. */
    searching?: boolean;
    onToggleSearch?: () => void;
    /**
     * Outil « Ajouter un lieu » (icône et libellé de la maquette de référence) : ouvre l'ajout d'un lieu par
     * recherche, clic sur la carte ou coordonnées ; absent si non fourni (lecture seule).
     */
    onAddPlace?: () => void;
    /** Tracés des trajets du jour, colorés par mode ; `highlighted` met en évidence leur clé. */
    lines?: LegLine[];
    /**
     * Contenu de la popup d'un marqueur d'étape ou d'idée, d'un tracé de trajet ou d'un lieu de
     * la découverte, ou d'un hébergement (« H »), comme sur la maquette de référence ; null : pas de popup.
     */
    popupFor?: (target: PopupTarget) => MapPopupContent | null;
    /**
     * Demande venue de la colonne : cadrage (zoom 15 au moins sur un lieu ou un résultat de
     * recherche, tracé entier pour un trajet) et popup. `seq` change à chaque demande.
     */
    focus?: { target: FocusTarget; seq: number } | null;
    /** La popup s'est fermée (croix, clic sur la carte, action). */
    onPopupClose?: (kind: PopupTarget['kind']) => void;
    /**
     * Choix d'une position (« Choisir sur la carte » de la fenêtre d'un lieu) : bandeau, curseur
     * en croix ; un clic sur la carte donne le point, Échap ou « Annuler » abandonne. Les clics
     * sur les marqueurs, tracés et lieux n'ouvrent alors rien.
     */
    placing?: {
      label: string;
      onPlace: (point: { lat: number; lng: number }) => void;
      onCancel: () => void;
    } | null;
    /** Zones du voyage (polygones), dessinées sous les tracés, les lieux et les marqueurs. */
    zones?: Zone[];
    /** Outil « Zone » (à côté de « Ajouter un lieu ») : lance le tracé ; absent si non fourni (lecture seule). */
    onAddZone?: () => void;
    /**
     * Tracé ou modification de forme en cours : bandeau, sommets ; les clics sur les marqueurs,
     * tracés et lieux n'ouvrent alors rien. Fin par `onZoneToolEnd` (sommets, ou null : abandon).
     */
    zoneTool?: ZoneTool | null;
    onZoneToolEnd?: (points: LngLat[] | null) => void;
  }

  let {
    points = [],
    highlighted = null,
    fitKey = '',
    onHover = () => {},
    onPick = () => {},
    onMarkerContextMenu = () => {},
    findPlaceAt,
    onViewChange = () => {},
    pois = [],
    hoveredPoi = null,
    onPickPoi = () => {},
    onHoverPoi = () => {},
    findBasemapPois,
    exploring = false,
    onToggleExplore,
    searching = false,
    onToggleSearch,
    onAddPlace,
    lines = [],
    popupFor = () => null,
    focus = null,
    onPopupClose = () => {},
    placing = null,
    zones = [],
    onAddZone,
    zoneTool = null,
    onZoneToolEnd = () => {},
  }: Props = $props();

  /** Choix d'une position ou outil de zone en cours : les clics ne visent que cette action. */
  const busy = () => placing !== null || zoneTool !== null;
  /** Sommets de la zone en cours (tracé ou modification), dessinés par la source du brouillon. */
  let draftPoints = $state.raw<LngLat[]>([]);
  /** Position du curseur pendant un tracé (ligne vers le prochain sommet) ; non réactive. */
  let draftCursor: LngLat | null = null;
  /** Sommet glissé (modification de forme) ; non réactif. */
  let dragIndex: number | null = null;
  /** Zone dont la popup est ouverte (contour épaissi). */
  let popupZone = $state<string | null>(null);

  let container: HTMLDivElement;
  let map = $state<MapLibreMap | undefined>();
  let MarkerClass: typeof Marker | undefined;
  let LngLatBoundsClass: typeof import('maplibre-gl').LngLatBounds | undefined;
  let styleId = $state<MapStyleId>('plan');
  /** Calques affichés par-dessus le fond (sentiers, feux, radar…), dans l'ordre de la liste. */
  let overlays = $state<OverlayId[]>([]);
  /** Image radar RainViewer, lue à la première activation du calque. */
  let radarFrame: RadarFrame | null = null;
  // Cache des marqueurs MapLibre, volontairement non réactif (mis à jour par les effets).
  // `el` est positionné par MapLibre ; `pin`, à l'intérieur, porte le visuel (et la mise en évidence).
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const markers = new Map<
    string,
    { marker: Marker; el: HTMLElement; pin: HTMLElement; icon?: string }
  >();
  let PopupClass: typeof Popup | undefined;
  /**
   * Popup ouverte (composant Svelte monté dans une popup MapLibre) et ce qu'elle montre.
   * `basemap` : lieu dessiné par le fond, absent de la découverte.
   */
  let popupRef:
    { kind: PopupTarget['kind']; key: string; popup: Popup; basemap: boolean } | undefined;
  /**
   * Change à chaque clic, clic droit ou déplacement : une recherche devenue inutile (lieu du fond,
   * géocodage inverse) est ignorée.
   */
  let clickSeq = 0;
  /** Lieux portant l'état `active` (survolé ou sélectionné) dans la source des lieux. */
  let activePois: string[] = [];
  /** Synchronisations reportées à la fin du chargement des tuiles (voir `whenStyleReady`). */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const pendingSyncs = new Set<string>();
  let lastFit = '';

  onMount(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;

    Promise.all([
      import('maplibre-gl'),
      // MapLibre 6 cherche son worker à côté de son module, ce que le bundling casse :
      // on fait émettre le fichier par Vite et on lui donne son URL.
      import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'),
    ]).then(([lib, worker]) => {
      if (disposed) return;
      lib.setWorkerUrl(worker.default);
      MarkerClass = lib.Marker;
      PopupClass = lib.Popup;
      LngLatBoundsClass = lib.LngLatBounds;
      const m = new lib.Map({
        container,
        style: styleFor(styleId),
        transformStyle: transformFor(styleId),
        // Vue d'ensemble de l'Europe tant que le voyage n'a pas d'étapes.
        center: [8, 47],
        zoom: 4,
        attributionControl: false,
      });
      m.setMissingStyleImageResolver(missingImageResolver(m));
      m.addControl(new lib.NavigationControl({ showCompass: false }), 'bottom-right');
      m.addControl(
        new lib.AttributionControl({
          compact: true,
          // Mentions exigées par les services de routage (politiques d'usage de FOSSGIS et Transitous).
          customAttribution: [
            'Itinéraires : <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">FOSSGIS</a> (OSRM), <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">signaler une erreur</a>',
            'Transports en commun : <a href="https://transitous.org/sources/" target="_blank" rel="noopener">Transitous</a>',
          ],
        }),
        'bottom-left',
      );
      m.on('contextmenu', (e) => {
        if (busy()) return;
        void openPlaceAt({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      });
      m.on('movestart', () => clickSeq++);
      const emitView = () => {
        const b = m.getBounds();
        onViewChange({
          bbox: { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() },
          zoom: m.getZoom(),
        });
      };
      m.on('load', emitView);
      m.on('moveend', emitView);
      // Un changement de fond (setStyle) efface les sources : on remet les zones, les tracés, les
      // lieux et la zone en cours (dans cet ordre : les zones restent dessous).
      m.on('style.load', () => {
        syncOverlays(m);
        syncZones(m);
        syncLines(m);
        syncPois(m);
        syncDraft(m);
      });
      registerZoneEvents(m);
      // Tracés de trajets : curseur et popup au clic (les tracés GPX, clé sans « > », n'en ont pas).
      for (const layer of ['legs', 'legs-dashed']) {
        m.on('mousemove', layer, (e) => {
          const key = e.features?.[0]?.properties?.key;
          if (typeof key === 'string' && key.includes('>')) m.getCanvas().style.cursor = 'pointer';
        });
        m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = ''));
        m.on('click', layer, (e) => {
          if (busy()) return;
          const key = e.features?.[0]?.properties?.key;
          if (typeof key === 'string' && key.includes('>')) {
            openPopup({ kind: 'leg', key }, [e.lngLat.lng, e.lngLat.lat]);
          }
        });
      }
      // Lieux de la découverte : survol, et clic au plus près (marge de quelques pixels).
      m.on('mousemove', POI_LAYER, (e) => {
        m.getCanvas().style.cursor = 'pointer';
        const id = e.features?.[0]?.properties?.id;
        if (typeof id === 'string') onHoverPoi(id);
      });
      m.on('mouseleave', POI_LAYER, () => {
        m.getCanvas().style.cursor = '';
        onHoverPoi(null);
      });
      m.on('click', (e) => {
        if (zoneTool) {
          zoneClick(m, [e.lngLat.lng, e.lngLat.lat]);
          return;
        }
        if (placing) {
          placing.onPlace({ lat: e.lngLat.lat, lng: e.lngLat.lng });
          return;
        }
        clickSeq++;
        const zoneId = zoneAt(m, e.point);
        const zoneLngLat: [number, number] = [e.lngLat.lng, e.lngLat.lat];
        if (!m.getLayer(POI_LAYER)) {
          void openBasemapPoiOrZone(m, e.point, zoneId, zoneLngLat);
          return;
        }
        const { x, y } = e.point;
        const t = POI_HIT_TOLERANCE_PX;
        const hits = m
          .queryRenderedFeatures(
            [
              [x - t, y - t],
              [x + t, y + t],
            ],
            { layers: [POI_LAYER] },
          )
          .flatMap((f) =>
            f.geometry.type === 'Point'
              ? [
                  {
                    id: String(f.properties?.id),
                    lng: f.geometry.coordinates[0]!,
                    lat: f.geometry.coordinates[1]!,
                  },
                ]
              : [],
          );
        const id = closestPoiId(hits, e.point, (ll) => m.project(ll));
        const poi = id ? pois.find((p) => p.id === id) : undefined;
        if (poi) {
          openPopup({ kind: 'poi', poi }, [poi.lng, poi.lat]);
          onPickPoi(poi);
        } else {
          void openBasemapPoiOrZone(m, e.point, zoneId, zoneLngLat);
        }
      });
      exposeForTests(m);
      // Le panneau gauche est redimensionnable : la carte suit la taille de son conteneur.
      observer = new ResizeObserver(() => m.resize());
      observer.observe(container);
      map = m;
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(draftFrame);
      observer?.disconnect();
      closePopup(false);
      map?.remove();
      const testWindow = window as unknown as Record<string, unknown>;
      delete testWindow.__mapPoisForTests;
      delete testWindow.__mapProjectForTests;
      delete testWindow.__mapZoomForTests;
      delete testWindow.__mapZonesForTests;
      delete testWindow.__mapZoneDraftForTests;
      delete testWindow.__mapHasLayerForTests;
    };
  });

  // Synchronise les marqueurs avec les points.
  $effect(() => {
    const m = map;
    if (!m || !MarkerClass) return;
    const wanted = new Set(points.map((p) => p.key));
    for (const [key, { marker }] of markers) {
      if (!wanted.has(key)) {
        marker.remove();
        markers.delete(key);
      }
    }
    if (popupRef?.kind === 'step' && !wanted.has(popupRef.key)) closePopup();
    for (const p of points) {
      let entry = markers.get(p.key);
      if (!entry) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'map-marker';
        el.addEventListener('mouseenter', () => onHover(p.key));
        el.addEventListener('mouseleave', () => onHover(null));
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (busy()) return;
          // Point à jour (nom, position) : `p` est celui de la création du marqueur.
          const current = points.find((x) => x.key === p.key) ?? p;
          openPopup({ kind: 'step', point: current }, [current.lng, current.lat]);
          onPick(current);
        });
        // Le clic droit ne doit pas remonter à la carte (popup du lieu le plus proche).
        el.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (busy()) return;
          const current = points.find((x) => x.key === p.key) ?? p;
          if (current.stepId) onMarkerContextMenu(current, { x: ev.clientX, y: ev.clientY });
        });
        // Visuel dans un élément intérieur : `scale` sur l'élément positionné par MapLibre
        // agrandirait aussi sa translation (le marqueur mis en évidence s'éloignerait du lieu).
        const pin = document.createElement('span');
        pin.className = 'pin';
        el.append(pin);
        entry = {
          el,
          pin,
          marker: new MarkerClass({ element: el, anchor: 'bottom' })
            .setLngLat([p.lng, p.lat])
            .addTo(m),
        };
        markers.set(p.key, entry);
      }
      entry.marker.setLngLat([p.lng, p.lat]);
      // Idée : icône de sa catégorie plutôt que du texte (le nom accessible garde « Idée · … »).
      // Le SVG vient de l'icône Lucide du type (`stepIconSvg`), refait seulement s'il change.
      if (p.idea && p.type) {
        if (entry.icon !== p.type) {
          entry.pin.innerHTML = stepIconSvg(p.type, 'currentColor', 15);
          entry.icon = p.type;
        }
        entry.el.dataset.icon = p.type;
      } else {
        entry.pin.textContent = p.label;
        entry.icon = undefined;
        delete entry.el.dataset.icon;
      }
      entry.el.title = p.name;
      entry.el.setAttribute('aria-label', `${p.label} · ${p.name}`);
      entry.el.style.setProperty('--c', `var(${p.color})`);
      entry.el.classList.toggle('faded', p.faded);
      entry.el.classList.toggle('idea', p.idea);
    }
  });

  /**
   * Ferme la popup. `notify` : prévenir la page (sélection effacée) ; pas quand une autre popup la
   * remplace, sinon la sélection du nouvel élément serait effacée aussitôt.
   */
  function closePopup(notify = true) {
    const ref = popupRef;
    if (!ref) return;
    if (!notify) popupRef = undefined;
    ref.popup.remove();
  }

  /** Décalage de la popup selon ce qu'elle désigne (marqueur en épingle, pastille, tracé). */
  const POPUP_OFFSET = { step: 36, poi: 20, leg: 8, place: 8, zone: 6 } as const;

  function targetKey(target: PopupTarget) {
    if (target.kind === 'step') return target.point.key;
    if (target.kind === 'leg') return target.key;
    if (target.kind === 'poi') return target.poi.id;
    if (target.kind === 'zone') return target.zoneId;
    return `place:${target.place.lat},${target.place.lng}`;
  }

  /** Zone sous le point de l'écran (la plus récente, dessinée au-dessus), ou null. */
  function zoneAt(m: MapLibreMap, point: { x: number; y: number }): string | null {
    if (!m.getLayer(ZONE_FILL_LAYER)) return null;
    const hits = m.queryRenderedFeatures([point.x, point.y], { layers: [ZONE_FILL_LAYER] });
    // Identifiant vide : zone qui vient d'être tracée, pas encore enregistrée (sans popup).
    const id = hits.map((f) => f.properties?.id).find((v) => typeof v === 'string' && v !== '');
    return typeof id === 'string' ? id : null;
  }

  /**
   * Clic sans lieu de la découverte : un lieu du fond (« Plan OSM France ») passe avant la zone
   * qui le contient ; sinon la popup de la zone s'ouvre au point cliqué. Rien sur un tracé de
   * trajet (il a sa popup) ; ignoré si un autre clic ou un déplacement est intervenu.
   */
  async function openBasemapPoiOrZone(
    m: MapLibreMap,
    point: { x: number; y: number },
    zoneId: string | null,
    lngLat: [number, number],
  ) {
    const click = clickSeq;
    if (await openBasemapPoi(m, point)) return;
    if (zoneId && click === clickSeq && !busy() && zones.some((z) => z.id === zoneId)) {
      openPopup({ kind: 'zone', zoneId }, lngLat);
    }
  }

  /**
   * Clic sur le fond « Plan OSM France » : lieux cherchés autour du clic (voir
   * `lib/map/basemapPois.ts`), popup du plus proche. Rien sur un tracé de trajet (il a sa popup),
   * sur un autre fond ou trop loin ; une recherche dépassée par un autre clic, un
   * déplacement ou un changement de fond est ignorée, une erreur aussi (clic sans effet).
   * Renvoie vrai si le clic est pris (popup ouverte, tracé de trajet sous le clic).
   */
  async function openBasemapPoi(m: MapLibreMap, point: { x: number; y: number }): Promise<boolean> {
    const legLayers = ['legs', 'legs-dashed'].filter((id) => m.getLayer(id));
    const onLeg =
      legLayers.length > 0 &&
      m
        .queryRenderedFeatures([point.x, point.y], { layers: legLayers })
        .some((f) => String(f.properties?.key ?? '').includes('>'));
    if (onLeg) return true;
    if (!findBasemapPois || !basemapPoisClickable(styleId, m.getZoom())) return false;
    const click = clickSeq;
    const t = BASEMAP_POI_TOLERANCE_PX;
    const sw = m.unproject([point.x - t, point.y + t]);
    const ne = m.unproject([point.x + t, point.y - t]);
    let found: Poi[];
    try {
      found = await findBasemapPois(
        { west: sw.lng, south: sw.lat, east: ne.lng, north: ne.lat },
        m.getZoom(),
      );
    } catch {
      return false;
    }
    // Clic dépassé : rien à ouvrir, pas même la zone.
    if (click !== clickSeq || busy() || !basemapPoisClickable(styleId, m.getZoom())) return true;
    const id = closestPoiId(found, point, (ll) => m.project(ll));
    const poi = found.find((p) => p.id === id);
    if (!poi) return false;
    openPopup({ kind: 'poi', poi }, [poi.lng, poi.lat], true);
    return true;
  }

  /**
   * Clic droit : lieu sous le clic, dans la popup d'un lieu découvert (ajout au jour ou aux idées).
   * Ignoré si un autre clic ou un déplacement est intervenu pendant la recherche.
   */
  async function openPlaceAt(point: { lat: number; lng: number }) {
    if (!findPlaceAt) return;
    const click = ++clickSeq;
    const place = await findPlaceAt(point);
    if (click !== clickSeq || busy()) return;
    openPopup({ kind: 'place', place }, [place.lng, place.lat]);
  }

  /** Popup comme la référence : catégorie, nom, notes, infos et actions (voir `lib/map/popups.ts`). */
  function openPopup(target: PopupTarget, lngLat: [number, number], basemap = false) {
    const m = map;
    const content = popupFor(target);
    if (!m || !PopupClass || !content) {
      closePopup();
      return;
    }
    closePopup(false);
    const element = document.createElement('div');
    const component = mount(MapPopup, {
      target: element,
      props: {
        content: {
          ...content,
          // Une action ferme la popup avant d'agir (éditeur, confirmation, ajout).
          actions: content.actions.map((a) => ({
            ...a,
            run: () => {
              closePopup();
              a.run();
            },
          })),
        },
      },
    });
    const popup = new PopupClass({
      className: 'map-popup',
      offset: POPUP_OFFSET[target.kind],
      maxWidth: '290px',
    })
      .setLngLat(lngLat)
      .setDOMContent(element)
      .addTo(m);
    // Fermeture par la croix, un clic sur la carte, une autre popup ou closePopup.
    popup.on('close', () => {
      void unmount(component);
      if (target.kind === 'zone' && popupZone === target.zoneId) popupZone = null;
      if (popupRef?.popup !== popup) return;
      popupRef = undefined;
      onPopupClose(target.kind);
    });
    popupRef = { kind: target.kind, key: targetKey(target), popup, basemap };
    if (target.kind === 'zone') popupZone = target.zoneId;
  }

  // Élément choisi dans la colonne : cadrage comme la référence (`focusPoi`, `focusRoute`) et popup.
  $effect(() => {
    const f = focus;
    const m = map;
    if (!f || !m) return;
    untrack(() => {
      const t = f.target;
      if (t.kind === 'step') {
        const p = points.find((x) => x.key === t.key);
        if (!p) return;
        m.flyTo({ center: [p.lng, p.lat], zoom: Math.max(m.getZoom(), 15), duration: 600 });
        openPopup({ kind: 'step', point: p }, [p.lng, p.lat]);
      } else if (t.kind === 'poi') {
        const poi = pois.find((x) => x.id === t.id);
        if (!poi) return;
        m.flyTo({ center: [poi.lng, poi.lat], zoom: Math.max(m.getZoom(), 15), duration: 600 });
        openPopup({ kind: 'poi', poi }, [poi.lng, poi.lat]);
      } else if (t.kind === 'place') {
        // Résultat de « Rechercher » : même popup qu'un lieu sous un clic droit.
        const place = t.place;
        m.flyTo({ center: [place.lng, place.lat], zoom: Math.max(m.getZoom(), 15), duration: 600 });
        openPopup({ kind: 'place', place }, [place.lng, place.lat]);
      } else {
        const line = lines.find((l) => l.key === t.key);
        if (!line || line.coordinates.length === 0 || !LngLatBoundsClass) return;
        const bounds = new LngLatBoundsClass();
        for (const c of line.coordinates) bounds.extend(c);
        m.fitBounds(bounds, { padding: 60, maxZoom: 16, duration: 600 });
        // Popup au milieu du tracé, comme la popup d'une polyligne Leaflet.
        const middle = line.coordinates[Math.floor(line.coordinates.length / 2)]!;
        openPopup({ kind: 'leg', key: t.key }, middle);
      }
    });
  });

  // Popup d'un trajet ou d'un lieu qui n'existe plus (supprimé, autre jour, découverte fermée).
  $effect(() => {
    // Lus avant tout : `popupRef` n'est pas réactif, et sans popup au premier passage l'effet
    // n'aurait sinon aucune dépendance (il ne se relancerait jamais).
    void lines;
    void pois;
    void zones;
    const ref = popupRef;
    if (ref?.kind === 'leg' && !lines.some((l) => l.key === ref.key)) closePopup();
    if (ref?.kind === 'poi' && !ref.basemap && !pois.some((p) => p.id === ref.key)) closePopup();
    if (ref?.kind === 'zone' && !zones.some((z) => z.id === ref.key)) closePopup();
  });

  /** Couleur réelle d'une variable CSS (MapLibre ne lit pas les variables). */
  function cssColor(name: string) {
    const style = getComputedStyle(container);
    return style.getPropertyValue(name).trim() || style.getPropertyValue('--muted').trim();
  }

  /**
   * Lance `run` tout de suite si le style est prêt, sinon une seule fois à la fin du chargement.
   * `isStyleLoaded()` reste faux tant que des tuiles chargent : sans ce report, une mise à jour
   * arrivée pendant un déplacement de la carte était perdue jusqu'au changement suivant.
   */
  function whenStyleReady(m: MapLibreMap, key: string, run: () => void) {
    if (m.isStyleLoaded()) {
      run();
      return;
    }
    if (pendingSyncs.has(key)) return;
    pendingSyncs.add(key);
    m.once('idle', () => {
      pendingSyncs.delete(key);
      run();
    });
  }

  /** Met à jour (ou crée) la source et les couches des tracés de trajets. */
  function syncLines(m: MapLibreMap) {
    whenStyleReady(m, 'lines', () => applyLines(m));
  }

  function applyLines(m: MapLibreMap) {
    const data: Parameters<import('maplibre-gl').GeoJSONSource['setData']>[0] = {
      type: 'FeatureCollection',
      features: lines.map((l) => ({
        type: 'Feature',
        properties: {
          key: l.key,
          color: cssColor(l.color),
          dashed: l.dashed,
          highlighted: l.key === highlighted,
        },
        geometry: { type: 'LineString', coordinates: l.coordinates },
      })),
    };
    const source = m.getSource('legs') as import('maplibre-gl').GeoJSONSource | undefined;
    if (source) {
      source.setData(data);
      return;
    }
    m.addSource('legs', { type: 'geojson', data });
    const paint: import('maplibre-gl').LineLayerSpecification['paint'] = {
      'line-color': ['get', 'color'],
      'line-width': ['case', ['get', 'highlighted'], 7, 4],
      'line-opacity': ['case', ['get', 'highlighted'], 1, 0.8],
    };
    m.addLayer({
      id: 'legs',
      type: 'line',
      source: 'legs',
      filter: ['!', ['get', 'dashed']],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint,
    });
    m.addLayer({
      id: 'legs-dashed',
      type: 'line',
      source: 'legs',
      filter: ['get', 'dashed'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { ...paint, 'line-dasharray': [1, 1.6] },
    });
  }

  // Tracés des trajets (et mise en évidence au survol de leur tuile).
  $effect(() => {
    const m = map;
    void lines;
    void highlighted;
    if (m) syncLines(m);
  });

  /** Met à jour (ou crée) la source et la couche des lieux de la découverte. */
  function syncPois(m: MapLibreMap) {
    whenStyleReady(m, 'pois', () => applyPois(m));
  }

  function applyPois(m: MapLibreMap) {
    const data = poiFeatureCollection(pois, (p) => cssColor(STEP_TYPE_INFO[p.stepType].color));
    const source = m.getSource(POI_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined;
    if (source) source.setData(data);
    else {
      // `promoteId` : l'identifiant du lieu sert d'identifiant à l'état `active`.
      m.addSource(POI_SOURCE, { type: 'geojson', data, promoteId: 'id' });
      m.addLayer(poiLayer(cssColor('--marker-ring')));
      m.addLayer(poiIconLayer());
      void addPoiIcons(m);
    }
    // Nouvelles données ou nouveau fond : on repart d'aucun état, puis on repose les bons.
    m.removeFeatureState({ source: POI_SOURCE });
    activePois = [];
    applyActivePois(m);
  }

  /** Images des icônes des types, chargées une fois par page (le changement de fond les efface). */
  let poiIcons: Promise<Map<StepType, HTMLImageElement>> | undefined;

  /**
   * Ajoute au style les icônes des pastilles. Le résolveur d'images manquantes a pu poser une image
   * vide sous le même nom pendant le chargement : elle est remplacée (MapLibre redessine alors les
   * pastilles concernées). Une icône qui ne se charge pas laisse la pastille sans icône.
   */
  async function addPoiIcons(m: MapLibreMap) {
    poiIcons ??= (async () => {
      const color = cssColor('--marker-ring');
      const entries = await Promise.all(
        STEP_TYPES.map(async (t) => {
          const image = await loadStepIconImage(t, color).catch(() => null);
          return image ? ([[t, image]] as const) : [];
        }),
      );
      return new Map(entries.flat());
    })();
    const images = await poiIcons;
    try {
      // Couche absente : fond changé entre-temps (le nouveau fond reprend les icônes).
      if (!m.getLayer(POI_ICON_LAYER)) return;
      for (const [type, image] of images) {
        const id = poiIconId(type);
        if (m.hasImage(id)) m.removeImage(id);
        m.addImage(id, image, { pixelRatio: POI_ICON_PIXEL_RATIO });
      }
    } catch {
      // Carte supprimée pendant le chargement (page quittée).
    }
  }

  /**
   * Pose l'état `active` sur le lieu survolé sur la carte, et seulement lui. Un lieu choisi dans la
   * liste n'est pas mis en évidence : sa popup le désigne, comme pour « Rechercher ».
   */
  function applyActivePois(m: MapLibreMap) {
    if (!m.getSource(POI_SOURCE)) return;
    const known = new Set(pois.map((p) => p.id));
    const wanted = [hoveredPoi].filter((id): id is string => id !== null && known.has(id));
    for (const id of activePois) {
      if (!wanted.includes(id)) m.setFeatureState({ source: POI_SOURCE, id }, { active: false });
    }
    for (const id of wanted) m.setFeatureState({ source: POI_SOURCE, id }, { active: true });
    activePois = wanted;
  }

  // Lieux de la découverte.
  $effect(() => {
    const m = map;
    void pois;
    if (m) syncPois(m);
  });

  // Lieu de la découverte survolé.
  $effect(() => {
    const m = map;
    void hoveredPoi;
    if (m) applyActivePois(m);
  });

  /** Met à jour (ou crée) la source et les couches des zones, sous les tracés et les lieux. */
  function syncZones(m: MapLibreMap) {
    whenStyleReady(m, 'zones', () => applyZones(m));
  }

  function applyZones(m: MapLibreMap) {
    const hidden = zoneTool?.kind === 'reshape' ? zoneTool.zoneId : null;
    const data = zoneFeatureCollection(zones, cssColor, popupZone, hidden);
    const source = m.getSource(ZONE_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined;
    if (source) {
      source.setData(data);
      return;
    }
    m.addSource(ZONE_SOURCE, { type: 'geojson', data });
    const before = ['legs', 'legs-dashed', POI_LAYER, 'zone-draft-fill'].find((id) =>
      m.getLayer(id),
    );
    for (const layer of zoneLayers()) m.addLayer(layer, before);
  }

  // Zones du voyage (contour épaissi pour celle dont la popup est ouverte).
  $effect(() => {
    const m = map;
    void zones;
    void popupZone;
    void zoneTool;
    if (m) syncZones(m);
  });

  /** Met à jour (ou crée) la source et les couches de la zone en cours, au-dessus de tout. */
  function syncDraft(m: MapLibreMap) {
    whenStyleReady(m, 'draft', () => applyDraft(m));
  }

  function draftData() {
    return draftFeatureCollection(
      draftPoints,
      zoneTool?.kind === 'draw' ? draftCursor : null,
      zoneTool?.kind === 'reshape',
    );
  }

  function applyDraft(m: MapLibreMap) {
    const source = m.getSource(DRAFT_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined;
    if (source) {
      source.setData(draftData());
      return;
    }
    m.addSource(DRAFT_SOURCE, { type: 'geojson', data: draftData() });
    for (const layer of draftLayers(cssColor('--accent-strong'), cssColor('--surface'))) {
      m.addLayer(layer);
    }
  }

  /**
   * Redessine la zone en cours à la prochaine image (curseur, sommet glissé) : une seule écriture
   * par image, quel que soit le nombre d'événements. Pas de `whenStyleReady`, qui attendrait la
   * fin du chargement des tuiles et ferait traîner le tracé derrière le pointeur.
   */
  let draftFrame = 0;
  function scheduleDraft(m: MapLibreMap) {
    if (draftFrame) return;
    draftFrame = requestAnimationFrame(() => {
      draftFrame = 0;
      const source = m.getSource(DRAFT_SOURCE) as import('maplibre-gl').GeoJSONSource | undefined;
      if (source) source.setData(draftData());
      else syncDraft(m);
    });
  }

  // Début ou fin d'un outil de zone : sommets de départ, popup fermée, double-clic sans zoom.
  // Seul effet qui redessine la zone en cours : les gestes passent ensuite par `scheduleDraft`.
  $effect(() => {
    const tool = zoneTool;
    const m = map;
    untrack(() => {
      draftPoints = tool?.kind === 'reshape' ? tool.points.map(([lng, lat]) => [lng, lat]) : [];
      draftCursor = null;
      dragIndex = null;
      if (tool) closePopup();
      if (!m) return;
      syncDraft(m);
      m.getCanvas().style.cursor = '';
      if (tool) {
        m.doubleClickZoom.disable();
        return;
      }
      // Réactivé après coup : un tracé fermé par un double-clic sur le premier sommet se termine
      // au premier clic, et le second déclencherait sinon un zoom.
      setTimeout(() => {
        if (!zoneTool && map === m) m.doubleClickZoom.enable();
      }, 400);
    });
  });

  /** Sommet ou point milieu de la zone en cours sous le point de l'écran (sommet d'abord). */
  function draftHandleAt(
    m: MapLibreMap,
    point: { x: number; y: number },
  ): { role: 'vertex' | 'midpoint'; index: number } | null {
    const layers = [DRAFT_VERTEX_LAYER, DRAFT_MIDPOINT_LAYER].filter((id) => m.getLayer(id));
    if (layers.length === 0) return null;
    const t = VERTEX_TOLERANCE_PX;
    const hits = m.queryRenderedFeatures(
      [
        [point.x - t, point.y - t],
        [point.x + t, point.y + t],
      ],
      { layers },
    );
    const hit = hits.find((f) => f.properties?.role === 'vertex') ?? hits[0];
    const index = hit?.properties?.index;
    if (!hit || typeof index !== 'number') return null;
    return { role: hit.properties?.role === 'vertex' ? 'vertex' : 'midpoint', index };
  }

  /** Clic pendant un tracé : nouveau sommet, ou fermeture de la zone sur le premier sommet. */
  function zoneClick(m: MapLibreMap, p: LngLat) {
    if (zoneTool?.kind !== 'draw') return;
    const project = (q: LngLat) => m.project(q);
    if (closesRing(draftPoints, p, project, VERTEX_TOLERANCE_PX)) {
      finishZoneTool();
      return;
    }
    if (draftPoints.length >= ZONE_MAX_POINTS) return;
    draftPoints = addDrawPoint(draftPoints, p, project, VERTEX_TOLERANCE_PX);
    scheduleDraft(m);
  }

  /** Fin de l'outil : la zone tracée (trois sommets au moins) ou la forme modifiée. */
  function finishZoneTool() {
    if (!zoneTool || draftPoints.length < 3) return;
    onZoneToolEnd(draftPoints);
  }

  /**
   * Début du glisser d'un sommet (souris ou doigt) en modification de forme ; un point milieu
   * devient un nouveau sommet. Vrai si un sommet est saisi : la carte ne doit pas se déplacer.
   */
  function startVertexDrag(m: MapLibreMap, point: { x: number; y: number }, p: LngLat) {
    if (zoneTool?.kind !== 'reshape') return false;
    const handle = draftHandleAt(m, point);
    if (!handle) return false;
    if (handle.role === 'midpoint') {
      if (draftPoints.length >= ZONE_MAX_POINTS) return true;
      draftPoints = insertVertex(draftPoints, handle.index, p);
      dragIndex = handle.index + 1;
    } else {
      dragIndex = handle.index;
    }
    scheduleDraft(m);
    return true;
  }

  function dragVertexTo(m: MapLibreMap, p: LngLat) {
    if (dragIndex === null || zoneTool?.kind !== 'reshape') return;
    draftPoints = moveVertex(draftPoints, dragIndex, p);
    scheduleDraft(m);
  }

  /** Événements de la carte propres aux zones (tracé, sommets glissés, survol). */
  function registerZoneEvents(m: MapLibreMap) {
    m.on('mousemove', (e) => {
      if (!zoneTool) return;
      const p: LngLat = [e.lngLat.lng, e.lngLat.lat];
      if (zoneTool.kind === 'draw') {
        draftCursor = p;
        scheduleDraft(m);
      } else if (dragIndex !== null) {
        dragVertexTo(m, p);
      } else {
        m.getCanvas().style.cursor = draftHandleAt(m, e.point) ? 'move' : '';
      }
    });
    m.on('mousedown', (e) => {
      // `preventDefault` : la carte ne se déplace pas pendant qu'on glisse un sommet.
      if (startVertexDrag(m, e.point, [e.lngLat.lng, e.lngLat.lat])) e.preventDefault();
    });
    m.on('mouseup', () => (dragIndex = null));
    // Tablette : même geste au doigt (un seul doigt ; à deux doigts, la carte zoome).
    m.on('touchstart', (e) => {
      if (e.points.length !== 1) return;
      if (startVertexDrag(m, e.point, [e.lngLat.lng, e.lngLat.lat])) e.preventDefault();
    });
    m.on('touchmove', (e) => {
      if (dragIndex === null) return;
      e.preventDefault();
      dragVertexTo(m, [e.lngLat.lng, e.lngLat.lat]);
    });
    m.on('touchend', () => (dragIndex = null));
    m.on('touchcancel', () => (dragIndex = null));
    m.on('dblclick', (e) => {
      if (!zoneTool) return;
      e.preventDefault();
      if (zoneTool.kind === 'draw') {
        finishZoneTool();
        return;
      }
      const handle = draftHandleAt(m, e.point);
      if (handle?.role === 'vertex') {
        draftPoints = removeVertex(draftPoints, handle.index);
        scheduleDraft(m);
      }
    });
    // Survol d'une zone : curseur de clic (sa popup s'ouvre au clic).
    m.on('mousemove', ZONE_FILL_LAYER, () => {
      if (!busy()) m.getCanvas().style.cursor = 'pointer';
    });
    m.on('mouseleave', ZONE_FILL_LAYER, () => {
      if (!busy()) m.getCanvas().style.cursor = '';
    });
  }

  /** Clavier pendant un tracé : Échap abandonne, Entrée termine, Retour arrière retire un sommet. */
  function zoneKey(e: KeyboardEvent) {
    // Déjà traité (fenêtre ouverte, choix d'une position) : rien de plus.
    if (!zoneTool || e.defaultPrevented) return;
    if (e.key === 'Escape') {
      // Traité ici : une fenêtre réaffichée par l'abandon ne doit pas se fermer aussi.
      e.preventDefault();
      onZoneToolEnd(null);
      return;
    }
    // Entrée et Retour arrière ne visent le tracé que si le focus n'est nulle part ailleurs
    // (champ, bouton, tuile de la timeline…) : sur la page ou sur la carte.
    const target = e.target as Node | null;
    if (target !== document.body && !(target && container.contains(target))) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      finishZoneTool();
    } else if (e.key === 'Backspace' && zoneTool.kind === 'draw' && draftPoints.length > 0) {
      e.preventDefault();
      draftPoints = draftPoints.slice(0, -1);
      if (map) scheduleDraft(map);
    }
  }

  /**
   * Accès de test (e2e) : les lieux étant dessinés en WebGL, Playwright ne peut pas les trouver
   * dans le DOM. Sans effet pour l'utilisateur.
   */
  function exposeForTests(m: MapLibreMap) {
    const testWindow = window as unknown as {
      __mapPoisForTests?: () => {
        id: string;
        name: string;
        active: boolean;
        icon: string;
        iconReady: boolean;
      }[];
      __mapProjectForTests?: (lngLat: [number, number]) => { x: number; y: number };
      __mapZoomForTests?: () => number;
      __mapZonesForTests?: () => { id: string; color: string; opacity: number }[];
      __mapZoneDraftForTests?: () => { vertices: number } | null;
      __mapHasLayerForTests?: (id: string) => boolean;
    };
    testWindow.__mapPoisForTests = () => {
      if (!m.getLayer(POI_LAYER)) return [];
      // eslint-disable-next-line svelte/prefer-svelte-reactivity
      const seen = new Map<
        string,
        { id: string; name: string; active: boolean; icon: string; iconReady: boolean }
      >();
      for (const f of m.queryRenderedFeatures({ layers: [POI_LAYER] })) {
        const id = String(f.properties?.id);
        const icon = String(f.properties?.icon);
        seen.set(id, {
          id,
          name: String(f.properties?.name),
          active: m.getFeatureState({ source: POI_SOURCE, id }).active === true,
          icon,
          // L'image vide du résolveur d'images manquantes fait 1 × 1 px.
          iconReady:
            m.getLayer(POI_ICON_LAYER) !== undefined && (m.getImage(icon)?.data.width ?? 0) > 1,
        });
      }
      return [...seen.values()];
    };
    testWindow.__mapProjectForTests = (lngLat) => {
      const p = m.project(lngLat);
      return { x: p.x, y: p.y };
    };
    testWindow.__mapZoomForTests = () => m.getZoom();
    testWindow.__mapZonesForTests = () => {
      if (!m.getLayer(ZONE_FILL_LAYER)) return [];
      // eslint-disable-next-line svelte/prefer-svelte-reactivity
      const seen = new Map<string, { id: string; color: string; opacity: number }>();
      for (const f of m.queryRenderedFeatures({ layers: [ZONE_FILL_LAYER] })) {
        const id = String(f.properties?.id);
        // Zones enregistrées seulement (l'aperçu d'une zone qu'on nomme a un identifiant vide).
        if (!id) continue;
        seen.set(id, {
          id,
          color: String(f.properties?.color),
          opacity: Number(f.properties?.opacity),
        });
      }
      return [...seen.values()];
    };
    testWindow.__mapZoneDraftForTests = () => (zoneTool ? { vertices: draftPoints.length } : null);
    testWindow.__mapHasLayerForTests = (id) => m.getLayer(id) !== undefined;
  }

  // Mise en évidence du point survolé. `highlighted` est lu hors de la boucle : sans marqueur au
  // premier passage (carte encore en chargement), l'effet n'aurait sinon aucune dépendance et ne
  // se relancerait jamais. Il suit aussi les points (marqueurs créés ou recréés).
  $effect(() => {
    const current = highlighted;
    void map;
    void points;
    for (const [key, { el }] of markers) el.classList.toggle('highlighted', key === current);
  });

  // Recadrage sur les points quand la vue change (jour sélectionné, ajout du premier point…).
  $effect(() => {
    const m = map;
    // Cadrage sur les étapes placées ; les idées ne servent que s'il n'y a rien d'autre.
    const placed = points.filter((p) => !p.idea);
    const framed = placed.length > 0 ? placed : points;
    const key = `${fitKey}|${framed.length}`;
    if (!m || !LngLatBoundsClass || key === lastFit) return;
    lastFit = key;
    if (framed.length === 0) return;
    if (framed.length === 1) {
      m.easeTo({ center: [framed[0]!.lng, framed[0]!.lat], zoom: Math.max(m.getZoom(), 13) });
      return;
    }
    const bounds = new LngLatBoundsClass();
    for (const p of framed) bounds.extend([p.lng, p.lat]);
    m.fitBounds(bounds, { padding: 70, maxZoom: 14, duration: 600 });
  });

  function selectStyle(id: MapStyleId) {
    if (id === styleId) return;
    styleId = id;
    // Sans diff : plan et satellite partagent le style Liberty, MapLibre appliquerait un diff
    // sans émettre `style.load`, et les tracés et lieux ajoutés par l'appli seraient perdus.
    map?.setStyle(styleFor(id), { diff: false, transformStyle: transformFor(id) });
  }

  /**
   * Ajoute ou retire les calques. Appelé à chaque `style.load` (un changement de fond les efface)
   * et au changement d'une case : insérés sous les couches de l'appli, dans l'ordre de la liste.
   */
  function syncOverlays(m: MapLibreMap) {
    for (const id of OVERLAY_IDS) {
      const layer = overlayLayer(id);
      const present = m.getLayer(layer.id) !== undefined;
      const wanted = overlays.includes(id);
      if (wanted && !present) {
        const source = overlaySource(id, { now: new Date(), radar: radarFrame });
        if (!source) continue;
        if (!m.getSource(layer.source)) m.addSource(layer.source, source);
        const before = overlayBeforeId(m.getStyle().layers, [
          ZONE_SOURCE,
          'legs',
          POI_SOURCE,
          DRAFT_SOURCE,
        ]);
        m.addLayer({ ...layer, paint: { ...layer.paint } }, before);
      } else if (!wanted && present) {
        m.removeLayer(layer.id);
        if (m.getSource(layer.source)) m.removeSource(layer.source);
      }
    }
  }

  async function setOverlay(id: OverlayId, shown: boolean) {
    overlays = shown
      ? OVERLAY_IDS.filter((o) => o === id || overlays.includes(o))
      : overlays.filter((o) => o !== id);
    // Radar : l'adresse de la dernière image change toutes les 10 minutes, lue à l'activation.
    if (id === 'radar' && shown) {
      radarFrame = await fetchRadarFrame();
      if (!radarFrame) {
        overlays = overlays.filter((o) => o !== 'radar');
        return;
      }
    }
    if (!map) return;
    try {
      syncOverlays(map);
    } catch {
      // Style pas encore chargé (« Style is not done loading ») : `style.load` posera le calque.
    }
  }
</script>

<!-- data-leg-lines et data-leg-colors : nombre et couleurs des tracés (le canevas WebGL n'est pas
     lisible par les e2e). -->
<svelte:window
  onkeydown={(e) => {
    if (placing && e.key === 'Escape') {
      // Traité ici : la fenêtre réaffichée par l'abandon ne doit pas se fermer aussi.
      e.preventDefault();
      placing.onCancel();
    }
    zoneKey(e);
  }}
  onmouseup={() => (dragIndex = null)}
/>

<div
  class="map-wrap"
  class:placing={placing !== null || zoneTool?.kind === 'draw'}
  class:busy={placing !== null || zoneTool !== null}
  data-testid="trip-map"
  data-leg-lines={lines.length}
  data-hiking={overlays.includes('hiking')}
  data-overlays={overlays.join(' ')}
  data-leg-colors={lines.map((l) => l.color).join(' ')}
>
  <div class="map" bind:this={container}></div>
  {#if placing}
    <!-- Bandeau du choix d'une position, en haut de la carte. -->
    <div class="placing-banner" role="status">
      <span>Cliquez sur la carte pour placer « {placing.label} »</span>
      <button type="button" class="btn btn-ghost" onclick={() => placing?.onCancel()}
        >Annuler</button
      >
    </div>
  {:else if zoneTool?.kind === 'draw'}
    <!-- Tracé d'une zone, comme « Tracer une ligne ou une forme » de My Maps. -->
    <div class="placing-banner" role="status">
      <span
        >Cliquez pour placer les sommets ; cliquez le premier point ou double-cliquez pour terminer</span
      >
      <button type="button" class="btn btn-ghost" onclick={() => onZoneToolEnd(null)}
        >Annuler</button
      >
      <button
        type="button"
        class="btn btn-primary"
        disabled={draftPoints.length < 3}
        onclick={finishZoneTool}>Terminer</button
      >
    </div>
  {:else if zoneTool?.kind === 'reshape'}
    <div class="placing-banner" role="status">
      <span
        >Glissez les sommets de « {zoneTool.label} » ; double-cliquez un sommet pour le retirer</span
      >
      <button type="button" class="btn btn-ghost" onclick={() => onZoneToolEnd(null)}
        >Annuler</button
      >
      <button type="button" class="btn btn-primary" onclick={finishZoneTool}
        >Enregistrer la forme</button
      >
    </div>
  {/if}
  {#if (onAddPlace || onAddZone || onToggleExplore || onToggleSearch) && !zoneTool}
    <!-- Outils regroupés dans une seule pilule en haut à gauche : Explorer la zone, Rechercher un
         lieu, Ajouter un lieu, Zone. -->
    <div class="tools">
      {#if onToggleExplore}
        <button
          type="button"
          class="tool"
          data-tool="explore"
          aria-pressed={exploring}
          onclick={onToggleExplore}
        >
          <Compass size={15} />Explorer la zone
        </button>
      {/if}
      {#if onToggleSearch}
        <button
          type="button"
          class="tool"
          data-tool="search"
          aria-pressed={searching}
          onclick={onToggleSearch}
        >
          <Search size={15} />Rechercher un lieu
        </button>
      {/if}
      {#if onAddPlace && !placing}
        <button type="button" class="tool" data-tool="add" onclick={onAddPlace}>
          <MapPin size={15} />Ajouter un lieu
        </button>
      {/if}
      {#if onAddZone && !placing}
        <button type="button" class="tool" data-tool="zone" onclick={onAddZone}>
          <Pentagon size={15} />Zone
        </button>
      {/if}
    </div>
  {/if}
  <!-- Fond de carte en bas à droite, au-dessus du zoom, comme sur la maquette de référence. -->
  <div class="basemap">
    <BasemapPicker
      value={styleId}
      onSelect={selectStyle}
      {overlays}
      onOverlayChange={(id, shown) => void setOverlay(id, shown)}
    />
  </div>
</div>

<style>
  .map-wrap {
    position: relative;
    height: 100%;
    min-height: 0;
    /* Conteneur de taille : le menu des fonds se borne à la hauteur de la carte (`cqh`). */
    container-type: size;
  }

  .map {
    position: absolute;
    inset: 0;
    background: var(--surface-2);
  }

  /* Choix d'une position ou tracé d'une zone : curseur en croix partout sur la carte (tracés
     compris). Pendant ces actions et la modification d'une forme, les marqueurs laissent passer
     le clic, qui tombe là où il est fait. */
  .placing :global(.maplibregl-canvas) {
    cursor: crosshair !important;
  }

  .busy :global(.map-marker) {
    pointer-events: none;
  }

  .placing-banner {
    position: absolute;
    top: 14px;
    left: 50%;
    z-index: 3;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: 6px 6px 6px 14px;
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow-float);
    color: var(--fg);
    font: 600 13px var(--font-display);
    translate: -50% 0;
    /* Consignes du tracé d'une zone : sur deux lignes si la carte est étroite. */
    width: max-content;
    max-width: calc(100% - 28px);
  }

  .placing-banner .btn {
    flex: none;
    min-height: 30px;
  }

  /* En haut à gauche ; `--map-tools-inset` les décale quand un panneau recouvre le bord gauche de
     la carte (« Plein écran »). */
  .tools {
    position: absolute;
    top: 14px;
    left: calc(14px + var(--map-tools-inset, 0px));
    /* Libellés longs : sur une carte étroite, la pilule passe sur deux lignes. */
    max-width: calc(100% - 28px - var(--map-tools-inset, 0px));
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
    padding: 5px;
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow-float);
  }

  /* Au-dessus du zoom de MapLibre (en bas à droite, 29 px par bouton). */
  .basemap {
    position: absolute;
    right: 10px;
    bottom: 84px;
    z-index: 2;
    /* Hauteur du menu ouvert : la carte moins ce décalage, le bouton (36 px), l'écart (8 px) et
       une marge haute de 10 px. */
    --basemap-menu-max: calc(100cqh - 84px - 36px - 8px - 10px);
  }

  .tool {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    height: 28px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
    font: 600 12px var(--font-display);
    cursor: pointer;
    transition:
      background-color var(--dur-fast),
      color var(--dur-fast);
  }

  .tool:hover {
    background: var(--surface-2);
    color: var(--fg);
  }

  .tool[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }

  /*
   * Chaque outil a son geste, porté par l'icône (le bouton ne bouge pas) : la boussole cherche le
   * nord, la loupe s'incline, l'épingle saute, le pentagone tourne d'un cinquième de tour.
   */
  .tool :global(svg) {
    flex: none;
    transition: transform var(--dur-pop) var(--ease-pop);
  }

  .tool[data-tool='explore']:hover :global(svg),
  .tool[data-tool='explore'][aria-pressed='true'] :global(svg) {
    transform: rotate(90deg);
  }

  .tool[data-tool='search']:hover :global(svg) {
    transform: rotate(-14deg) scale(1.12);
  }

  .tool[data-tool='add']:hover :global(svg) {
    transform: translateY(-2px);
  }

  .tool[data-tool='zone']:hover :global(svg) {
    transform: rotate(72deg);
  }

  /* Marqueurs créés par MapLibre hors du composant : styles globaux. */
  /* Élément positionné par MapLibre (`transform` en ligne) : ni visuel, ni `transform`, ni
     `scale`, ni transition ici. `scale` s'appliquerait aussi à la translation et éloignerait le
     marqueur de son lieu ; le visuel et sa mise en évidence sont sur `.pin`, à l'intérieur. */
  :global(.map-marker) {
    /* Au-dessus des lieux proposés par la découverte. */
    z-index: 1;
    display: grid;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    /* Explicite : la valeur par défaut (`all`, 0 s) n'anime rien mais ressemble à une transition. */
    transition: none;
  }

  /* Anneau de focus sur la pastille : il en suit la forme et l'agrandissement. */
  :global(.map-marker:focus-visible) {
    outline: none;
  }

  :global(.map-marker:focus-visible .pin) {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }

  :global(.map-marker .pin) {
    display: grid;
    place-items: center;
    min-width: 30px;
    height: 30px;
    padding: 0 6px;
    border: 2px solid var(--marker-ring);
    border-radius: 15px 15px 15px 4px;
    background: var(--c);
    color: var(--on-type);
    font: 700 12px var(--font-display);
    box-shadow: var(--shadow-marker);
    transform-origin: 50% 100%;
    transition: scale 0.12s;
  }

  :global(.map-marker.highlighted) {
    z-index: 2;
  }

  :global(.map-marker.highlighted .pin) {
    scale: 1.25;
  }

  :global(.map-marker.faded) {
    opacity: 0.45;
  }

  /* Idée (pas encore placée) : marqueur clair à contour pointillé, sans numéro, sous les étapes. */
  :global(.map-marker.idea) {
    z-index: 0;
  }

  /* Idée sélectionnée ou survolée : au-dessus des étapes, comme une étape mise en évidence
     (la règle `.idea`, venue après, l'emportait à spécificité égale). */
  :global(.map-marker.idea.highlighted) {
    z-index: 2;
  }

  :global(.map-marker.idea .pin) {
    border: 2px dashed var(--c);
    background: var(--surface);
    color: var(--c);
  }

  /* Info-bulle au-dessus de tout ce que dessine la carte : marqueurs (même mis en évidence),
     pastilles WebGL, bandeaux et boutons de la carte. */
  :global(.map-popup) {
    z-index: 5;
  }

  /* Popups de la carte, comme la référence : coins de 14 px, ombre douce, croix discrète. */
  :global(.map-popup .maplibregl-popup-content) {
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--surface);
    box-shadow: var(--shadow-window);
    font-family: var(--font-body);
    /* Apparition : la fiche se pose sur son lieu. Le contenu s'anime, jamais le conteneur, que
       MapLibre positionne par un `transform` en ligne. */
    transform-origin: 50% 100%;
    animation: popup-in 0.2s var(--ease-out);
  }

  :global(.map-popup.maplibregl-popup-anchor-top .maplibregl-popup-content) {
    transform-origin: 50% 0;
  }

  :global(.map-popup .maplibregl-popup-tip) {
    animation: popup-tip-in 0.2s var(--ease-out);
  }

  @keyframes -global-popup-in {
    from {
      opacity: 0;
      transform: translateY(6px) scale(0.97);
    }
  }

  @keyframes -global-popup-tip-in {
    from {
      opacity: 0;
    }
  }

  :global(.map-popup .maplibregl-popup-close-button) {
    top: 4px;
    right: 6px;
    color: var(--muted);
    font-size: 18px;
  }

  :global(.map-popup.maplibregl-popup-anchor-bottom .maplibregl-popup-tip) {
    border-top-color: var(--surface);
  }

  :global(.map-popup.maplibregl-popup-anchor-top .maplibregl-popup-tip) {
    border-bottom-color: var(--surface);
  }
</style>
