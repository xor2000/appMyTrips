<script lang="ts">
  import {
    STEP_TYPE_INFO,
    checkOpening,
    openingWeekLines,
    type PlaceAbout,
    type PlacePhoto,
  } from '@mytrips/core';
  import Accessibility from 'lucide-svelte/icons/accessibility';
  import Award from 'lucide-svelte/icons/award';
  import BookOpen from 'lucide-svelte/icons/book-open';
  import CalendarCheck from 'lucide-svelte/icons/calendar-check';
  import Clock from 'lucide-svelte/icons/clock';
  import Cloud from 'lucide-svelte/icons/cloud';
  import CloudDrizzle from 'lucide-svelte/icons/cloud-drizzle';
  import CloudFog from 'lucide-svelte/icons/cloud-fog';
  import CloudLightning from 'lucide-svelte/icons/cloud-lightning';
  import CloudRain from 'lucide-svelte/icons/cloud-rain';
  import CloudSnow from 'lucide-svelte/icons/cloud-snow';
  import CloudSun from 'lucide-svelte/icons/cloud-sun';
  import ExternalLink from 'lucide-svelte/icons/external-link';
  import Globe from 'lucide-svelte/icons/globe';
  import Hourglass from 'lucide-svelte/icons/hourglass';
  import LocateFixed from 'lucide-svelte/icons/locate-fixed';
  import Phone from 'lucide-svelte/icons/phone';
  import Sun from 'lucide-svelte/icons/sun';
  import Ticket from 'lucide-svelte/icons/ticket';
  import WifiOff from 'lucide-svelte/icons/wifi-off';
  import X from 'lucide-svelte/icons/x';
  import { untrack } from 'svelte';
  import type { AboutQuery } from '#lib/api.ts';
  import { dayTabLabel, formatDistance, formatDuration, formatHour } from '#lib/format.ts';
  import type { PlaceInfoSubject } from '#lib/places/info.ts';
  import { STEP_ICONS } from '#lib/steps/icons.ts';
  import type { DayForecast, PlaceForecast } from '#lib/weather/openMeteo.ts';
  import Modal from '../Modal.svelte';
  import TabPanel from '../tabs/TabPanel.svelte';
  import Tabs from '../tabs/Tabs.svelte';

  /**
   * Fiche « Informations » d'un lieu, ouverte depuis son info-bulle : présentation, histoire,
   * photos, informations pratiques et météo. Seules les données réellement connues sont
   * affichées (un onglet sans contenu n'apparaît pas) ; les textes externes sont affichés comme
   * du texte, et les liens viennent de l'API (http(s) uniquement).
   */
  interface Props {
    subject: PlaceInfoSubject;
    /** Wikipédia, Wikidata, Commons, OpenStreetMap ; absent : données du voyage seules. */
    loadAbout?: (query: AboutQuery) => Promise<PlaceAbout>;
    /** Prévisions Open-Meteo ; absent : pas de météo. */
    loadForecast?: (lat: number, lng: number) => Promise<PlaceForecast | null>;
    /** Centre la carte sur le lieu (absent quand la carte n'est pas affichée). */
    onCenter?: () => void;
    onClose: () => void;
  }

  let { subject, loadAbout, loadForecast, onCenter, onClose }: Props = $props();

  const uid = `info-${Math.random().toString(36).slice(2)}`;
  // Le parent recrée la fiche pour un autre lieu : lue une fois.
  const place = untrack(() => subject);

  // Chargement posé dès le premier rendu : sinon le focus initial de `Modal` irait sur un bouton
  // aussitôt remplacé par le squelette.
  let about = $state<PlaceAbout | 'loading' | 'error' | null>(
    untrack(() => (place.about && loadAbout ? 'loading' : null)),
  );
  let forecast = $state<PlaceForecast | null>(null);

  let alive = true;
  let aboutRun = 0;

  /** Recherche en ligne (Wikipédia, Wikidata, OSM) ; relancée par « Réessayer ». */
  function loadOnline() {
    const query = place.about;
    const load = untrack(() => loadAbout);
    if (!query || !load) return;
    const run = ++aboutRun;
    about = 'loading';
    load(query)
      .then((a) => alive && run === aboutRun && (about = a))
      .catch(() => alive && run === aboutRun && (about = 'error'));
  }

  let infoEl = $state<HTMLDivElement>();
  /** « Réessayer » disparaît avec le bandeau d'erreur : le focus reste dans la fiche. */
  function retry() {
    infoEl?.focus();
    loadOnline();
  }

  $effect(() => {
    alive = true;
    untrack(loadOnline);
    const weather = untrack(() => loadForecast);
    if (weather && place.lat !== null && place.lng !== null) {
      weather(place.lat, place.lng)
        .then((f) => alive && (forecast = f))
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  });

  const known = $derived(typeof about === 'object' ? about : null);
  const Icon = $derived(STEP_ICONS[place.type]);
  const color = $derived(STEP_TYPE_INFO[place.type].color);
  const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase('fr') + s.slice(1);

  // --- Présentation ---
  const website = $derived(place.website ?? known?.website ?? null);
  const description = $derived(known?.description ? capitalize(known.description) : null);
  /** Section « Histoire » de l'article ; l'introduction passe alors dans « Présentation ». */
  const history = $derived(known?.history ?? null);
  const intro = $derived(history && known?.summary ? known.summary.extract : null);
  const highlights = $derived([
    ...(known?.facts?.heritage ?? []).map((label) => ({ label, heritage: true })),
    ...(known?.facts?.styles ?? []).map((label) => ({ label, heritage: false })),
  ]);
  const coords = $derived(
    place.lat !== null && place.lng !== null
      ? `${place.lat.toFixed(6)}, ${place.lng.toFixed(6)}`
      : null,
  );
  const osmLink = $derived(
    place.lat !== null && place.lng !== null
      ? `https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lng}#map=17/${place.lat}/${place.lng}`
      : null,
  );

  // --- Histoire ---
  const milestones = $derived.by(() => {
    const f = known?.facts;
    if (!f) return [];
    const rows: { value: string; label: string }[] = [];
    if (f.inception) rows.push({ value: f.inception, label: 'Construction' });
    if (f.opened) rows.push({ value: f.opened, label: 'Ouverture' });
    if (f.architects.length > 0) {
      rows.push({
        value: f.architects.join(', '),
        label: f.architects.length > 1 ? 'Architectes' : 'Architecte',
      });
    }
    if (f.styles.length > 0) rows.push({ value: f.styles.join(', '), label: 'Style' });
    return rows;
  });
  const hasHistory = $derived(
    !!known &&
      (!!known.summary || !!known.history || milestones.length > 0 || known.nearby.length > 0),
  );

  // --- Photos ---
  type Shot = { src: string; full: string; alt: string; credit: string; page: string | null };
  const photos = $derived.by((): Shot[] => {
    const own: Shot[] = place.photoUrl
      ? [
          {
            src: place.photoUrl,
            full: place.photoUrl,
            alt: place.name,
            credit: 'Votre photo',
            page: null,
          },
        ]
      : [];
    const commons = (known?.photos ?? []).map((p: PlacePhoto) => ({
      src: p.thumbUrl,
      full: p.zoomUrl,
      alt: place.name,
      credit: [p.author ?? 'Wikimedia Commons', p.license].filter(Boolean).join(' · '),
      page: p.pageUrl,
    }));
    return [...own, ...commons];
  });
  const banner = $derived(photos[0] ?? null);
  let zoomed = $state<Shot | null>(null);

  /** Échap ferme la photo agrandie seule (avant la fenêtre, qui ignore un Échap déjà traité). */
  function closeZoomOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape' && zoomed) {
      event.preventDefault();
      zoomed = null;
    }
  }
  let zoomClose = $state<HTMLButtonElement>();
  $effect(() => {
    if (zoomed) zoomClose?.focus();
  });

  // --- Infos pratiques ---
  const practical = $derived(known?.practical ?? null);
  const hours = $derived(place.openingHours ?? practical?.openingHours ?? null);
  const hoursSource = $derived(place.openingHours ? 'Saisis dans le lieu' : 'OpenStreetMap');
  const weekLines = $derived(openingWeekLines(hours));
  const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
  const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const visitDay = $derived(place.visit ? weekday(place.visit.date) : null);
  const openingStatus = $derived.by(() => {
    const v = place.visit;
    if (!v || !hours) return null;
    const status = checkOpening(hours, v.date, v.start, v.end);
    switch (status.kind) {
      case 'open':
        return { ok: true, label: `Ouvert pendant la visite (${v.start.time} → ${v.end.time})` };
      case 'closed_day':
        return { ok: false, label: 'Fermé le jour prévu' };
      case 'opens_later':
        return { ok: false, label: `Ouvre à ${formatHour(status.at)}, après l’arrivée prévue` };
      case 'closes_early':
        return { ok: false, label: `Ferme à ${formatHour(status.at)}, avant la fin de la visite` };
      default:
        return null;
    }
  });
  const phone = $derived(place.phone ?? practical?.phone ?? null);
  const fee = $derived.by(() => {
    if (practical?.fee === 'free') return 'Entrée gratuite';
    if (practical?.charge) return practical.charge;
    return practical?.fee === 'paid' ? 'Entrée payante' : null;
  });
  const WHEELCHAIR = {
    yes: 'Accessible en fauteuil roulant',
    limited: 'Accès partiel en fauteuil roulant',
    no: 'Non accessible en fauteuil roulant',
  } as const;
  const RESERVATION = {
    required: 'Réservation obligatoire',
    recommended: 'Réservation conseillée',
    yes: 'Réservation possible',
    no: 'Sans réservation',
  } as const;
  const booking = $derived(
    place.bookingRef || place.bookingUrl || practical?.reservation
      ? {
          ref: place.bookingRef,
          url: place.bookingUrl,
          rule: practical?.reservation ? RESERVATION[practical.reservation] : null,
        }
      : null,
  );
  const guide = $derived(known?.guide ?? null);
  const hasPractical = $derived(
    !!hours ||
      !!phone ||
      !!fee ||
      !!practical?.wheelchair ||
      !!booking ||
      (place.durationMin ?? 0) > 0 ||
      !!place.stay ||
      !!guide,
  );

  // --- Météo ---
  const weather = $derived.by(() => {
    const days = forecast?.days ?? [];
    if (days.length === 0) return null;
    const wanted = place.weatherDate;
    const index = wanted ? days.findIndex((d) => d.date === wanted) : 0;
    const from = Math.max(index, 0);
    return {
      focus: index >= 0 ? (days[index] ?? null) : null,
      week: days.slice(from, from + 7),
      beyond: wanted !== null && index < 0 && wanted > (days[0]?.date ?? ''),
    };
  });
  const WEATHER_ICONS = [
    { test: (c: number) => c === 0, icon: Sun },
    { test: (c: number) => c === 1 || c === 2, icon: CloudSun },
    { test: (c: number) => c === 3, icon: Cloud },
    { test: (c: number) => c === 45 || c === 48, icon: CloudFog },
    { test: (c: number) => c >= 51 && c <= 57, icon: CloudDrizzle },
    { test: (c: number) => (c >= 61 && c <= 67) || (c >= 80 && c <= 82), icon: CloudRain },
    { test: (c: number) => (c >= 71 && c <= 77) || c === 85 || c === 86, icon: CloudSnow },
    { test: (c: number) => c >= 95, icon: CloudLightning },
  ];
  const weatherIcon = (d: DayForecast) => WEATHER_ICONS.find((w) => w.test(d.code))?.icon ?? Cloud;

  // --- Rubriques et mise en page ---
  type Tab = 'pres' | 'hist' | 'photos' | 'prat' | 'meteo';
  const hasPresentation = $derived(
    !!description || !!intro || !!place.notes || highlights.length > 0,
  );
  /**
   * Rubriques remplies, dans l'ordre des onglets. `side` : faits courts (colonne étroite de la
   * page sans onglets) ; `main` : textes, liens et photos.
   */
  const sections = $derived(
    (
      [
        { id: 'pres', label: 'Présentation', shown: hasPresentation, col: 'main' },
        { id: 'hist', label: 'Histoire', shown: hasHistory, col: 'main' },
        { id: 'photos', label: 'Photos', shown: photos.length > 0, col: 'main' },
        { id: 'prat', label: 'Infos pratiques', shown: hasPractical, col: 'side' },
        { id: 'meteo', label: 'Météo', shown: weather !== null, col: 'side' },
      ] as const
    ).filter((s) => s.shown),
  );
  const loading = $derived(about === 'loading');
  /**
   * Onglets seulement quand ils servent : au moins trois rubriques, dont une longue (résumé
   * Wikipédia, plusieurs photos, horaires de la semaine). Sinon, une page en sections, sur deux
   * colonnes quand il y a à la fois des faits courts et des textes.
   */
  const LONG_SUMMARY = 280;
  const tabbed = $derived(
    sections.length >= 3 &&
      (Math.max(history?.length ?? 0, known?.summary?.extract.length ?? 0) > LONG_SUMMARY ||
        photos.length > 1 ||
        weekLines !== null),
  );
  const sideIds = $derived(sections.filter((s) => s.col === 'side').map((s) => s.id));
  const mainIds = $derived(sections.filter((s) => s.col === 'main').map((s) => s.id));
  const split = $derived(sideIds.length > 0 && mainIds.length > 0);
  const compact = $derived(!loading && !tabbed && !split);

  let tab = $state<Tab>('pres');
  // Premier onglet rempli tant que l'onglet choisi n'existe pas (ex. Présentation vide).
  const current = $derived(sections.some((s) => s.id === tab) ? tab : (sections[0]?.id ?? 'pres'));
  /** Bandeau du squelette : seulement si une image en ligne est probable (entité Wikidata). */
  const bannerExpected = $derived(!!place.about && 'ref' in place.about);

  const sources = $derived(
    [
      known?.summary || known?.history || (known?.nearby.length ?? 0) > 0 ? 'Wikipédia' : null,
      known?.facts || known?.description ? 'Wikidata' : null,
      (known?.photos.length ?? 0) > 0 ? 'Wikimedia Commons' : null,
      practical ? 'OpenStreetMap' : null,
      guide ? 'Wikivoyage' : null,
      weather ? 'Open-Meteo' : null,
    ].filter(Boolean),
  );

  /** Lien d'appel du premier numéro (un tag OSM peut en porter plusieurs, séparés par « ; »). */
  const telHref = (n: string) => `tel:${(n.split(';')[0] ?? '').replace(/[^\d+]/g, '')}`;
</script>

<!-- Liens de la fiche : tous externes (Wikipédia, Commons, OSM, site du lieu), pas de routes de
     l'application. -->
<svelte:window onkeydowncapture={closeZoomOnEscape} />

<!-- eslint-disable svelte/no-navigation-without-resolve -->
<Modal title={place.name} wide={!compact} medium={compact} steady {onClose}>
  {#snippet lead()}
    <span class="tile" style={`--pc: var(${color})`} aria-hidden="true"
      ><Icon size={22} strokeWidth={2.2} /></span
    >
  {/snippet}
  {#snippet subtitleContent()}
    <span class="cat" style={`--pc: var(${color})`}>{place.category}</span>
    {#if place.address}<span class="sep" aria-hidden="true"></span><span class="visually-hidden">
        ·
      </span>{place.address}{/if}
  {/snippet}
  {#snippet headExtra()}
    {#if onCenter || osmLink || website}
      <div class="head-actions">
        {#if onCenter}
          <button type="button" class="btn btn-soft small" onclick={onCenter}>
            <LocateFixed size={14} aria-hidden="true" />Centrer sur la carte
          </button>
        {/if}
        {#if osmLink}
          <a
            class="btn btn-soft small"
            href={osmLink}
            target="_blank"
            rel="noopener noreferrer"
            title={coords}>OpenStreetMap <ExternalLink size={13} aria-hidden="true" /></a
          >
        {/if}
        {#if website}
          <a
            class="btn btn-soft small site"
            href={website}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Globe size={14} aria-hidden="true" />Site officiel
          </a>
        {/if}
      </div>
    {/if}
  {/snippet}

  <div class="info" style={`--pc: var(${color})`} tabindex="-1" bind:this={infoEl}>
    <!-- Région d'annonce permanente : seul son texte change. -->
    <p class="visually-hidden" role="status">
      {loading ? 'Chargement des informations…' : ''}
    </p>
    {#if banner}
      <img class="banner" src={banner.src} alt="" loading="lazy" />
    {/if}

    {#if loading}
      <!-- Squelette aux proportions du contenu attendu ; affiché après 150 ms (pas de flash pour
           une réponse en cache). -->
      <div class="skeleton" data-testid="info-skeleton" aria-hidden="true">
        {#if !banner && bannerExpected}<div class="sk sk-banner"></div>{/if}
        {#if bannerExpected}<div class="sk-tabs">
            <span class="sk" style="width: 86px"></span><span class="sk" style="width: 58px"
            ></span><span class="sk" style="width: 52px"></span><span class="sk" style="width: 96px"
            ></span>
          </div>{/if}
        <div class="cols">
          <div>
            <span class="sk sk-h"></span>
            <span class="sk sk-line" style="width: 45%"></span>
            <span class="sk sk-line thin" style="width: 60%"></span>
            <span class="sk sk-line" style="width: 55%"></span>
            <span class="sk sk-line thin" style="width: 35%"></span>
            <span class="sk sk-h"></span>
            <span class="sk sk-line" style="width: 85%"></span>
            <span class="sk sk-line" style="width: 70%"></span>
          </div>
          <div class="main-col">
            <span class="sk sk-h"></span>
            <span class="sk sk-line"></span>
            <span class="sk sk-line" style="width: 96%"></span>
            <span class="sk sk-line" style="width: 98%"></span>
            <span class="sk sk-line" style="width: 92%"></span>
            <span class="sk sk-line" style="width: 64%"></span>
          </div>
        </div>
      </div>
    {:else}
      {#if about === 'error'}
        <div class="callout">
          <WifiOff size={16} aria-hidden="true" />
          <span>Informations en ligne indisponibles pour le moment.</span>
          <button type="button" class="btn btn-ghost small" onclick={retry}>Réessayer</button>
        </div>
      {/if}

      {#if tabbed}
        <Tabs
          tabs={sections.map((s) => ({ id: s.id, label: s.label }))}
          active={current}
          label="Rubriques du lieu"
          idPrefix={uid}
          onChange={(t) => (tab = t as Tab)}
        />
        <div class="panels">
          {#each sections as s (s.id)}
            <TabPanel id={s.id} active={current} idPrefix={uid}>
              <div class="flow">{@render section(s.id, true)}</div>
            </TabPanel>
          {/each}
        </div>
      {:else if split}
        <div class="page">
          <div class="flow" data-col="side">
            {#each sideIds as id (id)}{@render section(id, false)}{/each}
          </div>
          <div class="flow" data-col="main">
            {#each mainIds as id (id)}{@render section(id, false)}{/each}
          </div>
        </div>
      {:else if sections.length > 0}
        <div class="flow">
          {#each sections as s (s.id)}{@render section(s.id, false)}{/each}
        </div>
      {:else if about !== 'error'}
        <p class="empty">Aucune autre information sur ce lieu.</p>
      {/if}
    {/if}

    {#if zoomed}
      {@const shot = zoomed}
      <!-- Photo agrandie : Échap la ferme sans fermer la fiche. -->
      <div class="zoom" data-testid="photo-zoom">
        <figure>
          <img src={shot.full} alt={shot.alt} />
          <figcaption>{shot.credit}</figcaption>
        </figure>
        <button
          type="button"
          class="icon-btn close"
          aria-label="Fermer la photo"
          bind:this={zoomClose}
          onclick={() => (zoomed = null)}><X size={18} /></button
        >
      </div>
    {/if}
  </div>

  {#snippet actions()}
    <p class="sources">{sources.length > 0 ? `Sources : ${sources.join(', ')}` : ''}</p>
    <button type="button" class="btn btn-primary" onclick={onClose}>Fermer</button>
  {/snippet}
</Modal>

<!-- Rubrique `id`. `inTab` : dans son onglet (pleine largeur, colonnes internes) ; sinon dans
     la page sans onglets (colonnes de la page, météo réduite au jour prévu). -->
{#snippet section(id: string, inTab: boolean)}
  {#if id === 'pres'}
    <section class="sec">
      <h3>Présentation</h3>
      {#if description}<p class="lead">{description}</p>{/if}
      {#if intro}<p class="lead">{intro}</p>{/if}
      {#if place.notes}
        <p class="label">Vos notes</p>
        <p class="notes">{place.notes}</p>
      {/if}
      {#if highlights.length > 0}
        <ul class="chips" aria-label="Particularités">
          {#each highlights as h, i (i)}
            <li class="chip" class:heritage={h.heritage}>
              {#if h.heritage}<Award size={14} aria-hidden="true" />{/if}{h.label}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {:else if id === 'hist' && known}
    {#if inTab && (known.summary || history) && (milestones.length > 0 || known.nearby.length > 0)}
      <!-- Colonne étroite : repères puis « À voir autour » ; large : le texte. -->
      <div class="cols">
        <div class="flow" data-col="side">{@render milestonesBlock()}{@render nearbyBlock()}</div>
        <div class="flow main-col" data-col="main">{@render summaryBlock()}</div>
      </div>
    {:else}
      {@render milestonesBlock()}{@render summaryBlock()}{@render nearbyBlock()}
    {/if}
  {:else if id === 'photos'}
    <section class="sec">
      {#if !inTab}<h3>Photos</h3>{/if}
      <div class="gallery">
        {#each photos as p, i (i)}
          <figure>
            <button
              type="button"
              class="shot"
              aria-label={`Agrandir la photo : ${p.credit}`}
              onclick={() => (zoomed = p)}
            >
              <img src={p.src} alt={p.alt} loading="lazy" />
            </button>
            <figcaption>
              {#if p.page}
                <a href={p.page} target="_blank" rel="noopener noreferrer">{p.credit}</a>
              {:else}
                {p.credit}
              {/if}
            </figcaption>
          </figure>
        {/each}
      </div>
    </section>
  {:else if id === 'prat'}
    <div class="prat" class:with-hours={!!hours}>
      {#if hours}
        <section class="sec">
          <div class="sec-head">
            <h3><Clock size={14} aria-hidden="true" />Horaires</h3>
            {#if openingStatus}
              <span class="pill" class:bad={!openingStatus.ok}>{openingStatus.label}</span>
            {/if}
          </div>
          {#if weekLines}
            <table class="week">
              <tbody>
                {#each weekLines as line, i (i)}
                  <tr class:today={i === visitDay}>
                    <th scope="row">{DAYS[i]}</th>
                    <td>{line}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {:else}
            <p class="mono">{hours}</p>
          {/if}
          <p class="credit">{hoursSource}</p>
        </section>
      {/if}
      {#if phone || fee || (place.durationMin ?? 0) > 0 || practical?.wheelchair || booking || place.stay}
        <section class="sec">
          {#if !inTab}<h3>Infos pratiques</h3>{/if}
          <div class="facts">
            {#if phone}
              <div class="fact">
                <span class="fact-label"><Phone size={13} aria-hidden="true" />Téléphone</span>
                <a href={telHref(phone)}>{phone}</a>
              </div>
            {/if}
            {#if fee}
              <div class="fact">
                <span class="fact-label"><Ticket size={13} aria-hidden="true" />Tarifs</span>
                <span>{fee}</span>
              </div>
            {/if}
            {#if (place.durationMin ?? 0) > 0}
              <div class="fact">
                <span class="fact-label"
                  ><Hourglass size={13} aria-hidden="true" />Durée prévue</span
                >
                <span>{formatDuration(place.durationMin ?? 0)}</span>
              </div>
            {/if}
            {#if practical?.wheelchair}
              <div class="fact">
                <span class="fact-label"
                  ><Accessibility size={13} aria-hidden="true" />Accessibilité</span
                >
                <span>{WHEELCHAIR[practical.wheelchair]}</span>
              </div>
            {/if}
            {#if booking}
              <div class="fact">
                <span class="fact-label"
                  ><CalendarCheck size={13} aria-hidden="true" />Réservation</span
                >
                {#if booking.ref}<span>N° {booking.ref}</span>{/if}
                {#if booking.url}
                  <a href={booking.url} target="_blank" rel="noopener noreferrer">Réserver</a>
                {/if}
                {#if booking.rule}<span class="muted">{booking.rule}</span>{/if}
              </div>
            {/if}
            {#if place.stay}
              <div class="fact">
                <span class="fact-label"><CalendarCheck size={13} aria-hidden="true" />Séjour</span>
                <span>{place.stay.checkIn}</span>
                <span>{place.stay.checkOut}</span>
              </div>
            {/if}
          </div>
        </section>
      {/if}
      {#if guide}
        <section class="sec advice">
          <h3><BookOpen size={14} aria-hidden="true" />Avis et recommandations</h3>
          <p class="muted">Pas d’avis en ligne gratuits : conseils de visite dans le guide.</p>
          <a href={guide.url} target="_blank" rel="noopener noreferrer"
            >Guide Wikivoyage : {guide.title} <ExternalLink size={13} aria-hidden="true" /></a
          >
        </section>
      {/if}
    </div>
  {:else if id === 'meteo' && weather}
    <section class="sec">
      {#if !inTab}<h3>Météo</h3>{/if}
      {#if weather.focus}
        {@const W = weatherIcon(weather.focus)}
        <div class="weather-day" data-testid="weather-day">
          <W size={inTab ? 44 : 36} aria-hidden="true" />
          <div>
            <p class="label">
              {place.weatherDate ? 'Jour prévu' : 'Aujourd’hui'} · {dayTabLabel(weather.focus.date)}
            </p>
            <p class="big">
              {weather.focus.label} · {weather.focus.tMin}° / {weather.focus.tMax}°
            </p>
            <p class="muted">
              {weather.focus.rainChance !== null
                ? `Pluie ${weather.focus.rainChance} %`
                : ''}{forecast?.aqiLabel
                ? `${weather.focus.rainChance !== null ? ' · ' : ''}Air : ${forecast.aqiLabel} (${forecast.aqi})`
                : ''}
            </p>
          </div>
        </div>
      {:else if weather.beyond}
        <p class="muted">Prévisions disponibles 16 jours à l’avance : voici les prochains jours.</p>
      {/if}
      {#if inTab || !weather.focus}
        <!-- Hors onglet, sans jour prévu : 4 jours sur une ligne (la semaine reste à l'onglet). -->
        <ul class="days" class:short={!inTab}>
          {#each inTab ? weather.week : weather.week.slice(0, 4) as d, i (i)}
            {@const W = weatherIcon(d)}
            <li class:focus={d.date === weather.focus?.date}>
              <span class="day">{dayTabLabel(d.date)}</span>
              <W size={22} aria-hidden="true" />
              <span class="muted">{d.label}</span>
              <strong>{d.tMin}° / {d.tMax}°</strong>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}
{/snippet}

{#snippet milestonesBlock()}
  {#if milestones.length > 0}
    <section class="sec">
      <h3>Repères</h3>
      <ol class="timeline">
        {#each milestones as m, i (i)}
          <li><strong>{m.value}</strong><span>{m.label}</span></li>
        {/each}
      </ol>
      <p class="credit">Wikidata</p>
    </section>
  {/if}
{/snippet}

{#snippet summaryBlock()}
  {#if history || known?.summary}
    <section class="sec">
      <h3>Histoire</h3>
      <p class="lead history">{history ?? known?.summary?.extract}</p>
      {#if known?.summary}
        <a href={known.summary.url} target="_blank" rel="noopener noreferrer"
          >Lire l’article sur Wikipédia <ExternalLink size={13} aria-hidden="true" /></a
        >
      {/if}
      <p class="credit">Wikipédia · CC BY-SA</p>
    </section>
  {/if}
{/snippet}

{#snippet nearbyBlock()}
  {#if known && known.nearby.length > 0}
    <section class="sec">
      <h3>À voir autour (1 km)</h3>
      <ul class="nearby">
        {#each known.nearby as a, i (i)}
          <li>
            <a href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a>
            <span class="muted">{formatDistance(a.distanceM)}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
{/snippet}

<!-- eslint-enable svelte/no-navigation-without-resolve -->

<style>
  /* En-tête (rendu dans celui de `Modal`) : icône du type, catégorie, actions. */
  .tile {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    margin-top: 2px;
    border-radius: var(--icon-radius);
    background: color-mix(in srgb, var(--pc) var(--icon-tint), var(--surface));
    color: var(--pc);
  }

  .cat {
    color: color-mix(in srgb, var(--pc) 82%, var(--fg));
    font: 800 11px var(--font-display);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .sep {
    display: inline-block;
    width: 3px;
    height: 3px;
    margin: 0 8px 2px;
    border-radius: 50%;
    background: var(--muted);
    vertical-align: middle;
  }

  .head-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: var(--space-3);
  }

  .small {
    min-height: 30px;
    padding: 0 11px;
    font-size: 12.5px;
  }

  .site {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }

  /* Corps */
  .info {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
    container-type: inline-size;
  }

  .info:focus {
    outline: none;
  }

  .banner {
    display: block;
    width: 100%;
    height: 170px;
    border-radius: var(--radius-md);
    object-fit: cover;
    background: var(--surface-2);
  }

  /* Sections à la suite, séparées par un filet (plus d'encarts bordés). */
  .flow {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .flow > :global(* + *) {
    margin-top: var(--space-4);
    padding-top: var(--space-4);
    border-top: 1px solid var(--line);
  }

  .panels .flow {
    padding-top: var(--space-1);
  }

  .sec {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
  }

  /* Deux colonnes : étroite (faits courts) puis large (textes), séparées par un filet. */
  .page,
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.55fr);
    gap: var(--space-4) var(--space-8);
    align-items: start;
  }

  .page > [data-col='main'],
  .cols > .main-col {
    align-self: stretch;
    padding-left: var(--space-8);
    border-left: 1px solid var(--line);
  }

  @container (max-width: 620px) {
    .page,
    .cols {
      grid-template-columns: minmax(0, 1fr);
    }

    .page > [data-col='main'],
    .cols > .main-col {
      padding: var(--space-4) 0 0;
      border-top: 1px solid var(--line);
      border-left: 0;
    }
  }

  h3 {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    color: var(--accent-strong);
    font: 800 11px var(--font-display);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .sec-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .lead {
    margin: 0;
    font-size: 14.5px;
    line-height: 1.65;
  }

  .label {
    margin: 0;
    color: var(--muted);
    font: 800 11px var(--font-display);
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  /* Section « Histoire » de l'article : paragraphes gardés. */
  .history {
    white-space: pre-line;
  }

  .notes {
    margin: 0;
    font-size: 13.5px;
    white-space: pre-wrap;
  }

  .muted,
  .credit {
    margin: 0;
    color: var(--muted);
    font-size: 12.5px;
  }

  .credit {
    font-size: 11.5px;
  }

  .mono {
    margin: 0;
    font-family: var(--font-mono);
    font-size: 12px;
  }

  .empty {
    margin: 0;
    color: var(--muted);
    font-size: 13.5px;
  }

  .callout {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    color: var(--muted);
    font-size: 13px;
  }

  .callout button {
    margin-left: auto;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-1) 0 0;
    padding: 0;
    list-style: none;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 11px;
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    font-size: 12.5px;
    font-weight: 700;
  }

  .chip.heritage {
    background: var(--warn-soft);
  }

  a {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--accent-strong);
    font-weight: 700;
  }

  /* Boutons-liens de l'en-tête : pas la couleur des liens du texte. */
  .head-actions .btn {
    color: var(--fg);
  }

  .head-actions .btn.site {
    color: var(--accent-strong);
  }

  .timeline {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    margin: 0;
    padding: 0 0 0 16px;
    border-left: 2px solid var(--accent-soft);
    list-style: none;
  }

  .timeline li {
    position: relative;
    display: flex;
    flex-direction: column;
  }

  .timeline li::before {
    position: absolute;
    top: 4px;
    left: -22px;
    width: 10px;
    height: 10px;
    border: 2px solid var(--surface);
    border-radius: 50%;
    background: var(--accent);
    content: '';
  }

  .timeline strong {
    font-size: 15px;
  }

  .timeline span {
    color: var(--muted);
    font-size: 12.5px;
  }

  .nearby {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 13.5px;
  }

  .nearby li {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    padding: 6px 0;
    border-bottom: 1px dashed var(--line);
  }

  .nearby li:last-child {
    border-bottom: 0;
  }

  .nearby a {
    text-decoration: none;
  }

  .nearby a:hover {
    text-decoration: underline;
  }

  .nearby .muted {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: var(--space-3);
  }

  figure {
    margin: 0;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .shot {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: var(--surface-2);
    cursor: zoom-in;
  }

  .shot img {
    display: block;
    width: 100%;
    height: 150px;
    object-fit: cover;
  }

  figcaption {
    padding: 6px 10px;
    color: var(--muted);
    font-size: 11.5px;
    overflow-wrap: anywhere;
  }

  figcaption a {
    color: inherit;
    font-weight: 600;
  }

  .pill {
    padding: 2px 9px;
    border-radius: var(--radius-pill);
    background: var(--ok-soft);
    font-size: 11.5px;
    font-weight: 700;
  }

  .pill.bad {
    background: var(--bad-soft);
  }

  /* Infos pratiques : horaires et faits côte à côte quand la place le permet. */
  .prat {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .prat > .sec + .sec {
    padding-top: var(--space-4);
    border-top: 1px solid var(--line);
  }

  @container (min-width: 621px) {
    .prat.with-hours {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: var(--space-4) var(--space-8);
      align-items: start;
    }

    .prat.with-hours > .sec + .sec {
      padding-top: 0;
      border-top: 0;
    }

    .prat.with-hours > .advice {
      grid-column: 1 / -1;
      padding-top: var(--space-4);
      border-top: 1px solid var(--line);
    }
  }

  .week {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }

  .week th,
  .week td {
    padding: 5px 8px;
  }

  .week th {
    font-weight: 600;
    text-align: left;
  }

  .week td {
    font-family: var(--font-mono);
    font-size: 12px;
    text-align: right;
  }

  .week tr.today {
    background: var(--accent-soft);
  }

  .week tr.today th {
    font-weight: 800;
  }

  .facts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: var(--space-4) var(--space-6);
  }

  .fact {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 14px;
    font-weight: 700;
  }

  .fact .muted {
    font-weight: 500;
  }

  .fact-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font: 800 10.5px var(--font-display);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .weather-day {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    color: var(--warn);
  }

  .weather-day div {
    color: var(--fg);
  }

  .big {
    margin: 2px 0;
    font-size: 20px;
    font-weight: 800;
  }

  .days {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: var(--space-2);
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
  }

  .days li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: var(--space-2);
    border-radius: var(--radius-md);
    font-size: 12.5px;
    text-align: center;
  }

  .days.short {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-1);
  }

  .days.short li {
    padding: var(--space-1) 0;
  }

  .days li.focus {
    background: var(--accent-soft);
  }

  .day {
    font-weight: 800;
  }

  .sources {
    flex: 1;
    margin: 0;
    color: var(--muted);
    font-size: 11.5px;
  }

  /* Squelette de chargement */
  .skeleton {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    animation: skeleton-in 0.15s ease 0.15s both;
  }

  .sk {
    display: block;
    border-radius: 6px;
    background: linear-gradient(
      90deg,
      var(--surface-2) 0%,
      color-mix(in srgb, var(--surface-2) 40%, var(--surface)) 40%,
      var(--surface-2) 80%
    );
    background-size: 300% 100%;
    animation: shimmer 1.6s ease-in-out infinite;
  }

  .sk-banner {
    height: 170px;
    border-radius: var(--radius-md);
  }

  .sk-tabs {
    display: flex;
    gap: 22px;
    padding: 4px 0 13px;
    border-bottom: 1.5px solid var(--line);
  }

  .sk-tabs .sk {
    height: 12px;
    border-radius: 4px;
  }

  .sk-h {
    width: 90px;
    height: 9px;
    margin-bottom: var(--space-3);
    border-radius: 3px;
  }

  .sk-line {
    height: 12px;
    margin-bottom: 10px;
  }

  .sk-line.thin {
    height: 9px;
    margin-bottom: var(--space-4);
  }

  .skeleton .cols {
    min-height: 200px;
  }

  @keyframes skeleton-in {
    from {
      opacity: 0;
    }
  }

  @keyframes shimmer {
    from {
      background-position: 100% 0;
    }

    to {
      background-position: 0 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sk {
      animation: none;
    }
  }

  .zoom {
    position: fixed;
    inset: 0;
    z-index: 1;
    display: grid;
    place-items: center;
    padding: 40px;
    background: var(--scrim);
  }

  .zoom figure {
    max-width: min(1100px, 100%);
    max-height: 100%;
  }

  .zoom img {
    display: block;
    max-width: 100%;
    max-height: calc(100dvh - 140px);
    object-fit: contain;
  }

  .zoom .close {
    position: absolute;
    top: 16px;
    right: 16px;
    background: var(--surface);
  }
</style>
