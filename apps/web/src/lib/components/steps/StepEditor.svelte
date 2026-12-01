<script module lang="ts">
  import type { StepInput } from '#lib/api.ts';
  import type { StayValues } from './StayDialog.svelte';

  /** Lieu créé par la fenêtre « Nouveau lieu » : une étape (ou idée), ou un séjour. */
  export type NewPlaceResult =
    { kind: 'step'; input: StepInput; photo?: File } | { kind: 'stay'; values: StayValues };
</script>

<script lang="ts">
  import {
    STEP_TYPES,
    STEP_TYPE_INFO,
    checkOpening,
    defaultDuration,
    type Day,
    type LocalTime,
    type PlaceAbout as About,
    type GpxData,
    type Step,
    type StepPatch,
    type StepType,
  } from '@mytrips/core';
  import Camera from 'lucide-svelte/icons/camera';
  import CalendarRange from 'lucide-svelte/icons/calendar-range';
  import ImageIcon from 'lucide-svelte/icons/image';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import MapPin from 'lucide-svelte/icons/map-pin';
  import { onDestroy, untrack } from 'svelte';
  import { dayTitle, formatHour, formatKm } from '#lib/format.ts';
  import { readGpxFile } from '#lib/gpx/import.ts';
  import { STEP_ICONS } from '#lib/steps/icons.ts';
  import ElevationProfile from '../gpx/ElevationProfile.svelte';
  import Modal from '../Modal.svelte';
  import PlaceAbout from '../wiki/PlaceAbout.svelte';
  import type { AboutQuery } from '#lib/api.ts';

  interface Props {
    /** Étape modifiée ; en création, brouillon tiré du lieu choisi (sans identifiant). */
    step: Step;
    days: Day[];
    /** `create` : fenêtre « Nouveau lieu » (bouton « Ajouter un lieu » de la carte). */
    mode?: 'edit' | 'create';
    /** Modification : les champs changés (obligatoire hors création). */
    onSave?: (patch: StepPatch) => Promise<void>;
    /** Création : l'étape complète, ou un séjour (catégorie « Séjour »). */
    onCreate?: (result: NewPlaceResult) => Promise<void>;
    /** Création d'un séjour : date d'arrivée proposée (jour affiché). */
    stayDate?: string;
    /** Création : lecture d'un fichier GPX (analysé dans le navigateur). */
    readGpx?: (file: File) => Promise<{ name: string; gpx: GpxData }>;
    onDelete?: () => void;
    onClose: () => void;
    /**
     * Choix d'une nouvelle position en cliquant sur la carte (fenêtre masquée le temps du choix) :
     * le point cliqué, ou null si le choix est annulé.
     */
    onPickOnMap?: () => Promise<{ lat: number; lng: number } | null>;
    /** Import d'un GPX sur une randonnée (enregistré aussitôt). */
    onImportGpx?: (file: File) => Promise<void>;
    onRemoveGpx?: () => Promise<void>;
    /** Modification : URL de la photo actuelle du lieu (null sans photo). */
    photoUrl?: string | null;
    /** Modification : nouvelle photo, enregistrée aussitôt (réduite par la page). */
    onUploadPhoto?: (file: File) => Promise<void>;
    onRemovePhoto?: () => Promise<void>;
    /** Visite planifiée (date du jour et horaires calculés) : vérification des horaires d'ouverture. */
    visit?: { date: string; start: LocalTime; end: LocalTime } | null;
    /** « À propos » (Wikipédia, Wikidata) ; absent : pas de section (hors ligne). */
    loadAbout?: (query: AboutQuery) => Promise<About>;
  }

  let {
    step,
    days,
    mode = 'edit',
    onSave,
    onCreate,
    stayDate,
    readGpx = readGpxFile,
    onDelete,
    onClose,
    onPickOnMap,
    onImportGpx,
    onRemoveGpx,
    photoUrl = null,
    onUploadPhoto,
    onRemovePhoto,
    visit = null,
    loadAbout,
  }: Props = $props();

  /** « À propos » : entité Wikidata du lieu, sinon recherche par son nom et sa position. */
  const aboutQuery = untrack((): AboutQuery | null => {
    if (step.kind === 'group') return null;
    if (step.wikidata) return { ref: step.wikidata };
    return step.lat !== null && step.lng !== null
      ? { name: step.name, lat: step.lat, lng: step.lng }
      : null;
  });
  /** Section repliée à l'ouverture : rien n'est chargé avant de la déplier. */
  let aboutOpen = $state(false);

  /** Préfixe des identifiants des titres de sections. */
  const uid = Math.random().toString(36).slice(2);

  // Valeurs de départ, lues une seule fois à l'ouverture.
  const start = untrack(() => step);
  const creating = untrack(() => mode === 'create');

  let name = $state(start.name);
  /** Catégorie ; « Séjour » (`stay`) n'existe qu'en création. */
  let type = $state<StepType | 'stay'>(start.type ?? 'other');
  let durationMin = $state(start.durationMin);
  /** Création : durée saisie ; sinon, elle suit la catégorie (durée par défaut). */
  let durationTouched = $state(false);
  $effect(() => {
    const t = type;
    if (creating && t !== 'stay' && !untrack(() => durationTouched)) {
      durationMin = defaultDuration(t);
    }
  });
  const isStay = $derived(type === 'stay');
  // Séjour (création) : arrivée le jour affiché à 17:00, départ le lendemain à 10:00.
  const nextDay = (date: string) =>
    new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const firstStayDate = untrack(() => stayDate ?? days[0]?.date ?? '');
  let checkInDate = $state(firstStayDate);
  let checkInTime = $state('17:00');
  let checkOutDate = $state(firstStayDate ? nextDay(firstStayDate) : '');
  let checkOutTime = $state('10:00');
  let hasFixed = $state(start.fixedStart !== null);
  let fixedStart = $state(start.fixedStart ?? '09:00');
  let bookingRef = $state(start.bookingRef ?? '');
  let bookingUrl = $state(start.bookingUrl ?? '');
  let openingHours = $state(start.openingHours ?? '');
  /** Horaires d'ouverture saisis, comparés à la visite planifiée (suit la saisie). */
  const openingStatus = $derived(
    visit ? checkOpening(openingHours, visit.date, visit.start, visit.end) : null,
  );
  const openingCheck = $derived.by(() => {
    if (!visit || !openingStatus) return null;
    const from = formatHour(visit.start.time);
    const to = formatHour(visit.end.time);
    switch (openingStatus.kind) {
      case 'closed_day':
        return 'Fermé ce jour-là.';
      case 'closes_early':
        return `La visite (${from} → ${to}) dépasse la fermeture à ${formatHour(openingStatus.at)}.`;
      case 'opens_later':
        return `Arrivée à ${from}, avant l’ouverture à ${formatHour(openingStatus.at)}.`;
      default:
        return null;
    }
  });

  let useElevation = $state(start.useElevation);
  // Position à 6 décimales (environ 10 cm), comme la maquette ; texte pour garder la saisie.
  const coord = (v: number | null) => (v === null ? '' : v.toFixed(6));
  const startLat = coord(start.lat);
  const startLng = coord(start.lng);
  let lat = $state<string | number>(startLat);
  let lng = $state<string | number>(startLng);
  /** Fenêtre masquée pendant le choix d'une position sur la carte. */
  let picking = $state(false);

  async function pickOnMap() {
    if (!onPickOnMap) return;
    picking = true;
    try {
      const point = await onPickOnMap();
      if (point) {
        lat = coord(point.lat);
        lng = coord(point.lng);
      }
    } finally {
      picking = false;
    }
  }
  /** Création : tracé lu dans le navigateur, envoyé avec l'étape. */
  let draftGpx = $state<GpxData | null>(null);
  /** Tracé à jour (un import pendant l'édition met l'étape à jour). */
  const gpx = $derived(creating ? draftGpx : step.gpx);
  const isHike = $derived(type === 'hike');
  const gpxSummary = $derived(
    gpx
      ? [
          formatKm(gpx.stats.distanceM),
          gpx.stats.ascentM !== null && `D+ ${gpx.stats.ascentM} m`,
          gpx.stats.descentM !== null && `D− ${gpx.stats.descentM} m`,
          gpx.stats.isLoop && 'boucle',
        ]
          .filter(Boolean)
          .join(' · ')
      : '',
  );

  async function runGpx(action: () => Promise<void>) {
    error = null;
    busy = true;
    try {
      await action();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  function importFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (creating) {
      runGpx(async () => {
        draftGpx = (await readGpx(file)).gpx;
      });
    } else if (onImportGpx) runGpx(() => onImportGpx(file));
  }

  /** Retrait du tracé : celui du brouillon en création, celui de l'étape sinon. */
  function removeGpx() {
    if (creating) draftGpx = null;
    else if (onRemoveGpx) runGpx(onRemoveGpx);
  }
  let notes = $state(start.notes);

  /** Création : photo choisie, envoyée après la création du lieu ; aperçu local. */
  let draftPhoto = $state<File | null>(null);
  let draftPhotoUrl = $state<string | null>(null);
  const shownPhoto = $derived(creating ? draftPhotoUrl : photoUrl);
  onDestroy(() => {
    if (draftPhotoUrl) URL.revokeObjectURL(draftPhotoUrl);
  });

  function choosePhoto(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      error = 'Choisissez un fichier image (JPEG, PNG, WebP…).';
      return;
    }
    if (creating) {
      if (draftPhotoUrl) URL.revokeObjectURL(draftPhotoUrl);
      draftPhoto = file;
      draftPhotoUrl = URL.createObjectURL(file);
    } else if (onUploadPhoto) void runGpx(() => onUploadPhoto(file));
  }

  function removePhoto() {
    if (creating) {
      if (draftPhotoUrl) URL.revokeObjectURL(draftPhotoUrl);
      draftPhoto = null;
      draftPhotoUrl = null;
    } else if (onRemovePhoto) void runGpx(onRemovePhoto);
  }
  /** '' = liste d'idées. */
  let dayId = $state(start.dayId ?? '');
  let error = $state<string | null>(null);
  let busy = $state(false);

  const orNull = (v: string) => (v.trim() === '' ? null : v.trim());

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!name.trim()) {
      error = 'Le nom est obligatoire.';
      return;
    }
    // Le lien n'existe pas pour un séjour (champ masqué) : pas de contrôle.
    if (
      type !== 'stay' &&
      bookingUrl.trim() &&
      !/^https?:\/\/[^\s/?#]+\S*$/i.test(bookingUrl.trim())
    ) {
      error = 'Le lien de réservation doit commencer par http:// ou https://.';
      return;
    }
    if (creating) {
      await create();
      return;
    }
    const patch: StepPatch = {};
    // Les champs numériques renvoient un nombre, ou '' quand ils sont vides.
    if (String(lat) !== startLat || String(lng) !== startLng) {
      const la = Number(lat);
      const ln = Number(lng);
      if (String(lat).trim() === '' || !Number.isFinite(la) || la < -90 || la > 90) {
        error = 'La latitude doit être comprise entre -90 et 90.';
        return;
      }
      if (String(lng).trim() === '' || !Number.isFinite(ln) || ln < -180 || ln > 180) {
        error = 'La longitude doit être comprise entre -180 et 180.';
        return;
      }
      patch.lat = la;
      patch.lng = ln;
    }
    if (name.trim() !== start.name) patch.name = name.trim();
    if (notes !== start.notes) patch.notes = notes;
    const nextDay = dayId === '' ? null : dayId;
    if (nextDay !== start.dayId) patch.dayId = nextDay;
    if (type !== start.type && type !== 'stay') patch.type = type;
    if (durationMin !== start.durationMin) patch.durationMin = durationMin;
    const fixed = hasFixed ? fixedStart : null;
    if (fixed !== start.fixedStart) patch.fixedStart = fixed;
    if (orNull(bookingRef) !== start.bookingRef) patch.bookingRef = orNull(bookingRef);
    if (orNull(bookingUrl) !== start.bookingUrl) patch.bookingUrl = orNull(bookingUrl);
    if (orNull(openingHours) !== start.openingHours) patch.openingHours = orNull(openingHours);
    if (useElevation !== start.useElevation) patch.useElevation = useElevation;
    // Lieu renommé ou déplacé : son entité Wikidata ne le désigne plus forcément.
    if (start.wikidata && (patch.name !== undefined || patch.lat !== undefined)) {
      patch.wikidata = null;
    }
    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    error = null;
    busy = true;
    try {
      await onSave?.(patch);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  /** Point saisi (bornes vérifiées) ; message d'erreur sinon. */
  function readPoint(): { lat: number; lng: number } | string {
    const la = Number(lat);
    const ln = Number(lng);
    if (String(lat).trim() === '' || !Number.isFinite(la) || la < -90 || la > 90) {
      return 'La latitude doit être comprise entre -90 et 90.';
    }
    if (String(lng).trim() === '' || !Number.isFinite(ln) || ln < -180 || ln > 180) {
      return 'La longitude doit être comprise entre -180 et 180.';
    }
    return { lat: la, lng: ln };
  }

  /** Création : l'étape complète (durée seulement si saisie), ou le séjour. */
  async function create() {
    const point = readPoint();
    if (typeof point === 'string') {
      error = point;
      return;
    }
    let result: NewPlaceResult;
    if (type === 'stay') {
      if (!checkInDate || !checkOutDate || checkOutDate <= checkInDate) {
        error = 'Le départ doit être au moins le lendemain de l’arrivée.';
        return;
      }
      result = {
        kind: 'stay',
        values: {
          name: name.trim(),
          ...point,
          address: start.address,
          checkInDate,
          checkInTime,
          checkOutDate,
          checkOutTime,
          bookingRef: orNull(bookingRef),
        },
      };
    } else {
      result = {
        kind: 'step',
        input: {
          dayId: dayId === '' ? null : dayId,
          type,
          name: name.trim(),
          ...point,
          address: start.address,
          osmRef: start.osmRef,
          fixedStart: hasFixed ? fixedStart : null,
          notes,
          bookingRef: orNull(bookingRef),
          bookingUrl: orNull(bookingUrl),
          openingHours: orNull(openingHours),
          ...(durationTouched ? { durationMin } : {}),
          ...(draftGpx && type === 'hike' ? { gpx: draftGpx, useElevation } : {}),
        },
        ...(draftPhoto ? { photo: draftPhoto } : {}),
      };
    }
    error = null;
    busy = true;
    try {
      await onCreate?.(result);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
</script>

<Modal
  title={creating ? 'Nouveau lieu' : 'Modifier l’étape'}
  subtitle={creating
    ? 'Complétez les informations du lieu, puis ajoutez-le.'
    : 'Mettez à jour les informations de cette étape.'}
  hidden={picking}
  wide
  {onClose}
>
  <!-- Maquette A : identité du lieu à gauche, informations regroupées à droite. -->
  <form id="step-form" class="form two-cols" onsubmit={submit} novalidate>
    <div class="col identity">
      {#if !isStay}
        <!-- Photo du lieu (pas pour un séjour : ce n'est pas une étape). -->
        <div class="photo" class:empty={!shownPhoto}>
          {#if shownPhoto}
            <img src={shownPhoto} alt={name.trim() || 'Lieu'} />
          {:else}
            <ImageIcon size={28} aria-hidden="true" />
          {/if}
          {#if creating || onUploadPhoto}
            <div class="photo-actions">
              <label class="btn btn-soft file">
                <Camera size={14} aria-hidden="true" />{shownPhoto
                  ? 'Remplacer la photo'
                  : 'Ajouter une photo'}
                <input type="file" accept="image/*" disabled={busy} onchange={choosePhoto} />
              </label>
              {#if shownPhoto && (creating || onRemovePhoto)}
                <button
                  type="button"
                  class="btn btn-soft icon-only"
                  aria-label="Retirer la photo"
                  title="Retirer la photo"
                  disabled={busy}
                  onclick={removePhoto}><Trash2 size={14} aria-hidden="true" /></button
                >
              {/if}
            </div>
          {/if}
        </div>
      {/if}
      <label class="field ref">
        Nom du lieu
        <input type="text" bind:value={name} maxlength="200" />
      </label>
      {#if start.address}
        <p class="address">{start.address}</p>
      {/if}
      <!-- Catégories en grille de boutons icône et libellé (`.cat-grid` de la maquette). -->
      <fieldset class="field ref">
        <legend>Catégorie</legend>
        <div class="cat-grid">
          {#each STEP_TYPES as t (t)}
            {@const Icon = STEP_ICONS[t]}
            <label style={`--c: var(${STEP_TYPE_INFO[t].color})`}>
              <input
                class="visually-hidden"
                type="radio"
                name="step-type"
                value={t}
                bind:group={type}
              />
              <Icon size={18} aria-hidden="true" />
              <span>{STEP_TYPE_INFO[t].label}</span>
            </label>
          {/each}
          {#if creating}
            <!-- Séjour : hébergement sur plusieurs nuits (crée un séjour, pas une étape). -->
            <label style="--c: var(--type-hotel)">
              <input
                class="visually-hidden"
                type="radio"
                name="step-type"
                value="stay"
                bind:group={type}
              />
              <CalendarRange size={18} aria-hidden="true" />
              <span>Séjour</span>
            </label>
          {/if}
        </div>
      </fieldset>
    </div>

    <div class="col details">
      {#if isStay}
        <section class="group" aria-labelledby={`${uid}-stay`}>
          <h3 id={`${uid}-stay`}>Séjour</h3>
          <div class="field-row">
            <label class="field ref">
              Arrivée le
              <input type="date" bind:value={checkInDate} />
            </label>
            <label class="field ref">
              Arrivée à
              <input type="time" bind:value={checkInTime} />
            </label>
          </div>
          <div class="field-row">
            <label class="field ref">
              Départ le
              <input type="date" bind:value={checkOutDate} min={checkInDate} />
            </label>
            <label class="field ref">
              Départ à
              <input type="time" bind:value={checkOutTime} />
            </label>
          </div>
          <label class="field ref">
            N° de réservation
            <input type="text" bind:value={bookingRef} maxlength="200" />
          </label>
        </section>
      {:else}
        <section class="group" aria-labelledby={`${uid}-plan`}>
          <h3 id={`${uid}-plan`}>Planning</h3>
          <div class="field-row three">
            <label class="field ref">
              Jour
              <select bind:value={dayId}>
                {#each days as d, i (d.id)}
                  <option value={d.id}>J{i + 1} · {dayTitle(d.date)}</option>
                {/each}
                <option value="">Idées (pas encore placé)</option>
              </select>
            </label>
            <label class="field ref">
              Durée sur place (min)
              <input
                type="number"
                min="0"
                max="1440"
                step="5"
                bind:value={durationMin}
                oninput={() => (durationTouched = true)}
              />
            </label>
            <div class="fixed">
              <label class="check">
                <input type="checkbox" bind:checked={hasFixed} />
                Heure fixe
              </label>
              <label class="field ref" class:disabled={!hasFixed}>
                <span class="visually-hidden">Heure</span>
                <input type="time" bind:value={fixedStart} disabled={!hasFixed} />
              </label>
            </div>
          </div>
        </section>
      {/if}

      <section class="group" aria-labelledby={`${uid}-pos`}>
        <div class="group-head">
          <h3 id={`${uid}-pos`}>Position</h3>
          {#if onPickOnMap}
            <button type="button" class="btn btn-soft pick" onclick={pickOnMap}>
              <MapPin size={15} aria-hidden="true" />Choisir sur la carte
            </button>
          {/if}
        </div>
        <div class="field-row">
          <label class="field ref">
            Latitude
            <input type="number" step="any" min="-90" max="90" bind:value={lat} />
          </label>
          <label class="field ref">
            Longitude
            <input type="number" step="any" min="-180" max="180" bind:value={lng} />
          </label>
        </div>
      </section>

      {#if !isStay}
        <section class="group" aria-labelledby={`${uid}-infos`}>
          <h3 id={`${uid}-infos`}>Réservation et infos complémentaires</h3>
          <div class="field-row">
            <label class="field ref">
              N° de réservation
              <input type="text" bind:value={bookingRef} maxlength="200" />
            </label>
            <label class="field ref">
              Lien de réservation
              <input type="url" bind:value={bookingUrl} placeholder="https://…" />
            </label>
          </div>
          <label class="field ref">
            Horaires d’ouverture
            <input
              type="text"
              bind:value={openingHours}
              maxlength="500"
              placeholder="Format OpenStreetMap, ex. Mo-Fr 09:00-18:00"
            />
          </label>
          {#if openingCheck}
            <p class="opening-check" role="status" data-testid="opening-check">{openingCheck}</p>
          {:else if visit && openingHours.trim() !== '' && openingStatus?.kind === 'unknown'}
            <p class="hint" data-testid="opening-unknown">
              Format non compris : horaires non vérifiés.
            </p>
          {/if}
        </section>
        {#if isHike}
          <fieldset class="hike">
            <legend>Randonnée</legend>
            {#if gpx}
              <p class="stats">{gpxSummary}</p>
              <ElevationProfile track={gpx.track} />
            {/if}
            <label class="check">
              <input
                type="checkbox"
                bind:checked={useElevation}
                disabled={!gpx || gpx.stats.ascentM === null}
              />
              Inclure le dénivelé (+1 h / 600 m)
            </label>
            <div class="gpx-actions">
              {#if onImportGpx || creating}
                <label class="btn btn-soft file">
                  Importer un GPX
                  <input type="file" accept=".gpx,application/gpx+xml" onchange={importFile} />
                </label>
              {/if}
              {#if gpx && (onRemoveGpx || creating)}
                <button type="button" class="btn btn-ghost" disabled={busy} onclick={removeGpx}
                  >Retirer le GPX</button
                >
              {/if}
            </div>
            <p class="hint">
              La durée se calcule depuis le tracé, à la vitesse du voyage ; une durée saisie reste
              manuelle jusqu’au prochain changement d’option.
            </p>
          </fieldset>
        {/if}
        <!-- Pas de notes pour un séjour : sa fenêtre et sa carte ne les montrent pas. -->
        <label class="field ref notes">
          Notes
          <textarea rows="3" bind:value={notes} maxlength="5000"></textarea>
        </label>
        {#if loadAbout && aboutQuery}
          {@const query = aboutQuery}
          <section class="group" aria-labelledby={`${uid}-about`}>
            <h3 id={`${uid}-about`}>
              <button
                type="button"
                class="about-toggle"
                aria-expanded={aboutOpen}
                onclick={() => (aboutOpen = !aboutOpen)}>À propos</button
              >
            </h3>
            {#if aboutOpen}
              <PlaceAbout name={start.name} load={() => loadAbout(query)} />
            {/if}
          </section>
        {/if}
      {/if}
      {#if error}
        <p class="form-error" role="alert">{error}</p>
      {/if}
    </div>
  </form>

  {#snippet actions()}
    {#if !creating && onDelete}
      <button type="button" class="btn btn-danger-ghost" onclick={onDelete}>Supprimer</button>
      <span class="spacer"></span>
    {/if}
    <button type="button" class="btn btn-ghost" onclick={onClose}>Annuler</button>
    <button type="submit" form="step-form" class="btn btn-primary" disabled={busy}
      >{creating ? 'Ajouter' : 'Enregistrer'}</button
    >
  {/snippet}
</Modal>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  /* « Heure fixe » à côté de la durée : case et heure sur la ligne du champ. */
  .fixed {
    display: flex;
    align-items: flex-end;
    gap: var(--space-2);
  }

  .fixed .field {
    flex: 1;
  }

  .check {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 38px;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }

  .pick {
    align-self: flex-start;
    min-height: 32px;
    margin-top: -6px;
  }

  .disabled {
    opacity: 0.5;
  }

  .address {
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }

  .hike {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-3);
    border: 1.5px solid var(--line);
    border-radius: var(--radius-md);
  }

  .hike legend {
    padding: 0 var(--space-1);
    font-weight: 700;
  }

  .opening-check {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--warn-soft);
    color: var(--fg);
    font-size: 13px;
  }

  .stats,
  .hint {
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }

  .stats {
    color: var(--fg);
    font-family: var(--font-mono);
  }

  .gpx-actions {
    display: flex;
    gap: var(--space-2);
  }

  .file {
    position: relative;
    cursor: pointer;
  }

  .file input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  .spacer {
    flex: 1;
  }

  /* Deux colonnes (maquette A) : identité 330 px, informations regroupées. */
  .two-cols {
    display: grid;
    grid-template-columns: 330px minmax(0, 1fr);
    gap: var(--space-5, 20px);
  }

  .col {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }

  .identity .cat-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .photo {
    position: relative;
    height: 170px;
    border-radius: var(--radius-md);
    overflow: hidden;
    background: var(--accent-soft);
    color: var(--accent-strong);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .photo img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .photo-actions {
    position: absolute;
    right: var(--space-2);
    bottom: var(--space-2);
    display: flex;
    gap: var(--space-1);
  }

  .icon-only {
    width: 34px;
    padding: 0;
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1.5px solid var(--line);
    border-radius: var(--radius-md);
  }

  .group h3 {
    margin: 0;
    font: 800 11px var(--font-display);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--accent-strong);
  }

  /* Titre de section cliquable (même aspect que les autres titres). */
  .about-toggle {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    cursor: pointer;
  }

  .about-toggle::after {
    content: ' ▸';
  }

  .about-toggle[aria-expanded='true']::after {
    content: ' ▾';
  }

  .group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .field-row.three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
</style>
