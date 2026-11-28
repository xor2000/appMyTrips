<script lang="ts">
  import type { Place } from '@mytrips/core';
  import { onDestroy } from 'svelte';
  import MapPin from 'lucide-svelte/icons/map-pin';
  import { parseLatLng } from '#lib/steps/coords.ts';
  import Modal from '../Modal.svelte';

  /**
   * Choix d'un nouveau lieu : directement sur la carte, ou par ses coordonnées GPS. La recherche
   * par nom passe par l'outil « Rechercher » de la carte (menu contextuel des résultats).
   */
  interface Props {
    /** Lieu le plus proche d'un point (géocodage inverse, jamais en échec). */
    locate: (point: { lat: number; lng: number }) => Promise<Place>;
    /**
     * Choix d'un point sur la carte (fenêtre masquée pendant le choix), null si abandon ; absent
     * quand la carte n'est pas affichée (plein écran) : coordonnées seules.
     */
    onPickOnMap?: () => Promise<{ lat: number; lng: number } | null>;
    /** Lieu choisi : la fenêtre « Nouveau lieu » prend le relais. */
    onChoose: (place: Place) => void;
    onClose: () => void;
  }

  let { locate, onPickOnMap, onChoose, onClose }: Props = $props();

  /** Fenêtre fermée : une réponse tardive du géocodage inverse est ignorée. */
  let closed = false;
  onDestroy(() => (closed = true));
  let latText = $state('');
  let lngText = $state('');
  let error = $state<string | null>(null);
  let busy = $state(false);
  /** Fenêtre masquée pendant le choix d'un point sur la carte. */
  let picking = $state(false);

  /** Point choisi (carte ou coordonnées) : situé par le géocodage inverse, puis transmis. */
  async function usePoint(point: { lat: number; lng: number }) {
    busy = true;
    error = null;
    try {
      const place = await locate(point);
      if (!closed) onChoose(place);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  async function submitCoords(event: SubmitEvent) {
    event.preventDefault();
    const point = parseLatLng(latText, lngText);
    if (!point) {
      error =
        'Coordonnées invalides : latitude entre -90 et 90, longitude entre -180 et 180, en degrés décimaux (ex. 48.8584, 2.2945).';
      return;
    }
    await usePoint(point);
  }

  async function pickOnMap() {
    if (!onPickOnMap) return;
    picking = true;
    let point: { lat: number; lng: number } | null;
    try {
      point = await onPickOnMap();
    } finally {
      picking = false;
    }
    if (point) await usePoint(point);
  }
</script>

<Modal
  title="Ajouter un lieu"
  subtitle="Choisissez le lieu, puis complétez ses informations."
  hidden={picking}
  {onClose}
>
  {#if onPickOnMap}
    <!-- Lance aussitôt le choix : la fenêtre se masque jusqu'au clic sur la carte (Échap annule). -->
    <button
      type="button"
      class="btn btn-soft pick"
      disabled={busy}
      onclick={pickOnMap}
      data-autofocus
    >
      <MapPin size={16} aria-hidden="true" />Choisir sur la carte
    </button>
    <p class="hint">Puis cliquez à l’endroit du lieu ; Échap pour annuler.</p>
  {/if}
  <form id="coords-form" class="coords" onsubmit={submitCoords} novalidate>
    <fieldset class="field ref">
      <legend>{onPickOnMap ? 'Ou par ses coordonnées' : 'Par ses coordonnées'}</legend>
      <div class="field-row">
        <label class="field ref">
          Latitude
          <input
            type="text"
            inputmode="decimal"
            placeholder="48.8584 (ou « 48.8584, 2.2945 »)"
            bind:value={latText}
            data-autofocus={onPickOnMap ? undefined : true}
            oninput={() => (error = null)}
          />
        </label>
        <label class="field ref">
          Longitude
          <input type="text" inputmode="decimal" placeholder="2.2945" bind:value={lngText} />
        </label>
      </div>
    </fieldset>
    <button type="submit" class="btn btn-soft use" disabled={busy}>Utiliser ce point</button>
  </form>
  {#if busy}
    <p class="hint" role="status">Recherche du lieu…</p>
  {/if}
  {#if error}
    <p class="form-error" role="alert">{error}</p>
  {/if}

  {#snippet actions()}
    <button type="button" class="btn btn-ghost" onclick={onClose}>Annuler</button>
  {/snippet}
</Modal>

<style>
  .hint {
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }

  .pick,
  .use {
    align-self: flex-start;
  }

  .coords {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
</style>
