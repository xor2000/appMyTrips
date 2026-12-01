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
  import MapPin from 'lucide-svelte/icons/map-pin';
  import Phone from 'lucide-svelte/icons/phone';
  import Sun from 'lucide-svelte/icons/sun';
  import Ticket from 'lucide-svelte/icons/ticket';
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
    /** Wikipédia, Wikidata, Commons, OpenStreetMap ; absent hors ligne. */
    loadAbout?: (query: AboutQuery) => Promise<PlaceAbout>;
    /** Prévisions Open-Meteo ; absent hors ligne. */
    loadForecast?: (lat: number, lng: number) => Promise<PlaceForecast | null>;
    /** Centre la carte sur le lieu (absent quand la carte n'est pas affichée). */
    onCenter?: () => void;
    onClose: () => void;
  }

  let { subject, loadAbout, loadForecast, onCenter, onClose }: Props = $props();

  const uid = `info-${Math.random().toString(36).slice(2)}`;
  // Le parent recrée la fiche pour un autre lieu : lue une fois.
  const place = untrack(() => subject);

  let about = $state<PlaceAbout | 'loading' | 'error' | null>(null);
  let forecast = $state<PlaceForecast | null>(null);

  $effect(() => {
    let alive = true;
    const query = place.about;
    const load = untrack(() => loadAbout);
    if (query && load) {
      about = 'loading';
      load(query)
        .then((a) => alive && (about = a))
        .catch(() => alive && (about = 'error'));
    }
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
    !!known && (!!known.summary || milestones.length > 0 || known.nearby.length > 0),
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

  // --- Onglets ---
  type Tab = 'pres' | 'hist' | 'photos' | 'prat' | 'meteo';
  let tab = $state<Tab>('pres');
  const tabs = $derived(
    [
      { id: 'pres', label: 'Présentation', shown: true },
      { id: 'hist', label: 'Histoire', shown: hasHistory },
      { id: 'photos', label: 'Photos', shown: photos.length > 0 },
      { id: 'prat', label: 'Infos pratiques', shown: hasPractical },
      { id: 'meteo', label: 'Météo', shown: weather !== null },
    ].filter((t) => t.shown),
  );

  const sources = $derived(
    [
      known?.summary || (known?.nearby.length ?? 0) > 0 ? 'Wikipédia' : null,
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
<Modal
  title={place.name}
  subtitle={[place.category, place.address].filter(Boolean).join(' · ')}
  wide
  {onClose}
>
  <div class="info" style={`--pc: var(${color})`}>
    {#if banner}
      <img class="banner" src={banner.src} alt="" loading="lazy" />
    {/if}
    <div class="intro">
      <span class="tile" aria-hidden="true"><Icon size={20} strokeWidth={2.2} /></span>
      <span class="cat">{place.category}</span>
      {#if website}
        <a class="btn btn-soft site" href={website} target="_blank" rel="noopener noreferrer">
          <Globe size={15} aria-hidden="true" />Site officiel
        </a>
      {/if}
    </div>

    <Tabs
      {tabs}
      active={tab}
      label="Rubriques du lieu"
      idPrefix={uid}
      onChange={(t) => (tab = t as Tab)}
    />

    <div class="panels">
      <TabPanel id="pres" active={tab} idPrefix={uid}>
        <div class="grid pres">
          <div class="stack">
            {#if about === 'loading'}
              <p class="muted" role="status">Chargement des informations…</p>
            {:else if about === 'error'}
              <p class="muted">Informations en ligne indisponibles pour le moment.</p>
            {/if}
            {#if description || place.notes}
              <section class="card">
                <h3>Présentation</h3>
                {#if description}<p class="lead">{description}</p>{/if}
                {#if place.notes}
                  <p class="label">Vos notes</p>
                  <p class="notes">{place.notes}</p>
                {/if}
              </section>
            {/if}
            {#if highlights.length > 0}
              <section class="card">
                <h3>Particularités</h3>
                <ul class="chips">
                  {#each highlights as h, i (i)}
                    <li class="chip" class:heritage={h.heritage}>
                      {#if h.heritage}<Award size={14} aria-hidden="true" />{/if}{h.label}
                    </li>
                  {/each}
                </ul>
              </section>
            {/if}
          </div>
          {#if place.address || coords}
            <section class="card">
              <h3>Localisation</h3>
              <p class="row">
                <MapPin size={16} aria-hidden="true" />
                <span>
                  {#if place.address}<span>{place.address}</span>{/if}
                  {#if coords}<span class="mono">{coords}</span>{/if}
                </span>
              </p>
              <div class="links">
                {#if onCenter}
                  <button type="button" class="btn btn-ghost" onclick={onCenter}>
                    Centrer sur la carte
                  </button>
                {/if}
                {#if osmLink}
                  <a href={osmLink} target="_blank" rel="noopener noreferrer"
                    >Voir sur OpenStreetMap <ExternalLink size={13} aria-hidden="true" /></a
                  >
                {/if}
              </div>
            </section>
          {/if}
        </div>
      </TabPanel>

      {#if hasHistory && known}
        <TabPanel id="hist" active={tab} idPrefix={uid}>
          <div class="grid hist">
            {#if milestones.length > 0}
              <section class="card">
                <h3>Repères</h3>
                <ol class="timeline">
                  {#each milestones as m, i (i)}
                    <li><strong>{m.value}</strong><span>{m.label}</span></li>
                  {/each}
                </ol>
                <p class="credit">Wikidata</p>
              </section>
            {/if}
            <div class="stack">
              {#if known.summary}
                <section class="card">
                  <h3>Histoire</h3>
                  <p class="lead">{known.summary.extract}</p>
                  <a href={known.summary.url} target="_blank" rel="noopener noreferrer"
                    >Lire l’article sur Wikipédia <ExternalLink size={13} aria-hidden="true" /></a
                  >
                  <p class="credit">Wikipédia · CC BY-SA</p>
                </section>
              {/if}
              {#if known.nearby.length > 0}
                <section class="card">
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
            </div>
          </div>
        </TabPanel>
      {/if}

      {#if photos.length > 0}
        <TabPanel id="photos" active={tab} idPrefix={uid}>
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
        </TabPanel>
      {/if}

      {#if hasPractical}
        <TabPanel id="prat" active={tab} idPrefix={uid}>
          <div class="grid prat">
            {#if hours}
              <section class="card">
                <div class="card-head">
                  <h3><Clock size={15} aria-hidden="true" />Horaires</h3>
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
            <div class="facts">
              {#if phone}
                <div class="fact">
                  <span class="fact-label"><Phone size={14} aria-hidden="true" />Téléphone</span>
                  <a href={telHref(phone)}>{phone}</a>
                </div>
              {/if}
              {#if fee}
                <div class="fact">
                  <span class="fact-label"><Ticket size={14} aria-hidden="true" />Tarifs</span>
                  <span>{fee}</span>
                </div>
              {/if}
              {#if (place.durationMin ?? 0) > 0}
                <div class="fact">
                  <span class="fact-label"
                    ><Hourglass size={14} aria-hidden="true" />Durée prévue</span
                  >
                  <span>{formatDuration(place.durationMin ?? 0)}</span>
                </div>
              {/if}
              {#if practical?.wheelchair}
                <div class="fact">
                  <span class="fact-label"
                    ><Accessibility size={14} aria-hidden="true" />Accessibilité</span
                  >
                  <span>{WHEELCHAIR[practical.wheelchair]}</span>
                </div>
              {/if}
              {#if booking}
                <div class="fact">
                  <span class="fact-label"
                    ><CalendarCheck size={14} aria-hidden="true" />Réservation</span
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
                  <span class="fact-label"
                    ><CalendarCheck size={14} aria-hidden="true" />Séjour</span
                  >
                  <span>{place.stay.checkIn}</span>
                  <span>{place.stay.checkOut}</span>
                </div>
              {/if}
            </div>
            {#if guide}
              <section class="card advice">
                <h3><BookOpen size={15} aria-hidden="true" />Avis et recommandations</h3>
                <p class="muted">
                  Pas d’avis en ligne gratuits : conseils de visite dans le guide.
                </p>
                <a href={guide.url} target="_blank" rel="noopener noreferrer"
                  >Guide Wikivoyage : {guide.title} <ExternalLink size={13} aria-hidden="true" /></a
                >
              </section>
            {/if}
          </div>
        </TabPanel>
      {/if}

      {#if weather}
        <TabPanel id="meteo" active={tab} idPrefix={uid}>
          <div class="stack">
            {#if weather.focus}
              {@const W = weatherIcon(weather.focus)}
              <section class="card weather-day" data-testid="weather-day">
                <W size={48} aria-hidden="true" />
                <div>
                  <p class="label">
                    {place.weatherDate ? 'Jour prévu' : 'Aujourd’hui'} · {dayTabLabel(
                      weather.focus.date,
                    )}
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
              </section>
            {:else if weather.beyond}
              <p class="muted">
                Prévisions disponibles 16 jours à l’avance : voici les prochains jours.
              </p>
            {/if}
            <ul class="days">
              {#each weather.week as d, i (i)}
                {@const W = weatherIcon(d)}
                <li class:focus={d.date === weather.focus?.date}>
                  <span class="day">{dayTabLabel(d.date)}</span>
                  <W size={22} aria-hidden="true" />
                  <span class="muted">{d.label}</span>
                  <strong>{d.tMin}° / {d.tMax}°</strong>
                </li>
              {/each}
            </ul>
          </div>
        </TabPanel>
      {/if}
    </div>

    {#if sources.length > 0}
      <p class="sources">Sources : {sources.join(', ')}</p>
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
    <span class="spacer"></span>
    <button type="button" class="btn btn-primary" onclick={onClose}>Fermer</button>
  {/snippet}
</Modal>

<!-- eslint-enable svelte/no-navigation-without-resolve -->

<style>
  .info {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }

  .banner {
    display: block;
    width: 100%;
    height: 160px;
    border-radius: var(--radius-md);
    object-fit: cover;
    background: var(--surface-2);
  }

  .intro {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .tile {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    border-radius: var(--icon-radius);
    background: color-mix(in srgb, var(--pc) var(--icon-tint), var(--surface));
    color: var(--pc);
  }

  .cat {
    flex: 1;
    color: color-mix(in srgb, var(--pc) 82%, var(--fg));
    font: 800 11px var(--font-display);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .site {
    gap: 6px;
    text-decoration: none;
  }

  .panels {
    min-height: 260px;
  }

  .grid {
    display: grid;
    gap: var(--space-3);
    align-items: start;
  }

  .pres {
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  }

  .hist {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  }

  .prat {
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }

  @media (max-width: 760px) {
    .pres,
    .hist,
    .prat {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4, 16px);
    border: 1.5px solid var(--line);
    border-radius: var(--group-radius);
    background: var(--surface);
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

  .card-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .lead {
    margin: 0;
    font-size: 14px;
    line-height: 1.6;
  }

  .label {
    margin: 0;
    color: var(--muted);
    font: 800 11px var(--font-display);
    letter-spacing: 0.05em;
    text-transform: uppercase;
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
    font-family: var(--font-mono);
    font-size: 12px;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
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

  .row {
    display: flex;
    gap: var(--space-2);
    margin: 0;
    font-size: 13px;
  }

  .row > span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .row :global(svg) {
    flex: none;
    margin-top: 1px;
    color: var(--muted);
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    font-size: 13px;
  }

  a {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--accent-strong);
    font-weight: 700;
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
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 13.5px;
  }

  .nearby li {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .gallery {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: var(--space-3);
  }

  figure {
    margin: 0;
    overflow: hidden;
    border: 1.5px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface);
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
    gap: var(--space-2);
  }

  .fact {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: var(--space-3);
    border: 1.5px solid var(--line);
    border-radius: var(--radius-md);
    font-size: 13.5px;
    font-weight: 600;
  }

  .fact-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font: 800 11px var(--font-display);
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .advice {
    grid-column: 1 / -1;
    border-style: dashed;
  }

  .weather-day {
    flex-direction: row;
    align-items: center;
    gap: var(--space-4, 16px);
    color: var(--warn);
  }

  .weather-day div {
    color: var(--fg);
  }

  .big {
    margin: 2px 0;
    font-size: 22px;
    font-weight: 800;
  }

  .days {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .days li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: var(--space-2);
    border: 1.5px solid var(--line);
    border-radius: var(--radius-md);
    font-size: 12.5px;
    text-align: center;
  }

  .days li.focus {
    border-color: var(--accent);
  }

  .day {
    font-weight: 800;
  }

  .sources {
    margin: 0;
    color: var(--muted);
    font-size: 11.5px;
  }

  .spacer {
    flex: 1;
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
