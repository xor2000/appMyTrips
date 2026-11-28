<script module lang="ts">
  /** Valeurs d'une zone saisies dans la fenêtre (la forme se dessine sur la carte). */
  export interface ZoneValues {
    name: string;
    description: string;
    color: number;
    opacity: number;
  }
</script>

<script lang="ts">
  import {
    LEG_COLOR_COUNT,
    ZONE_OPACITY_DEFAULT,
    ZONE_OPACITY_MAX,
    ZONE_OPACITY_MIN,
    legColorVar,
    type Zone,
  } from '@mytrips/core';
  import { untrack } from 'svelte';
  import Check from 'lucide-svelte/icons/check';
  import { LEG_COLOR_NAMES } from '#lib/legs/legs.ts';
  import Modal from '../Modal.svelte';

  interface Props {
    /** Zone existante (modification), ou absente (zone qui vient d'être tracée). */
    zone?: Zone;
    onSave: (values: ZoneValues) => Promise<void>;
    onClose: () => void;
  }

  let { zone, onSave, onClose }: Props = $props();

  // Valeurs de départ, lues une seule fois à l'ouverture.
  const start = untrack(() => zone);
  let name = $state(start?.name ?? '');
  let description = $state(start?.description ?? '');
  let color = $state(start?.color ?? 0);
  /** Opacité du remplissage en pourcentage (curseur par pas de 5 %). */
  let percent = $state(Math.round((start?.opacity ?? ZONE_OPACITY_DEFAULT) * 100));
  let error = $state<string | null>(null);
  let busy = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!name.trim()) {
      error = 'Donnez un titre à la zone.';
      return;
    }
    busy = true;
    error = null;
    try {
      await onSave({ name: name.trim(), description, color, opacity: percent / 100 });
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
</script>

<Modal
  title={start ? 'Modifier la zone' : 'Nouvelle zone'}
  subtitle="Une zone délimite un secteur sur la carte : quartier à éviter, à explorer…"
  {onClose}
>
  <form id="zone-form" class="form" onsubmit={submit} novalidate>
    <label class="field ref">
      Titre
      <input
        type="text"
        bind:value={name}
        maxlength="200"
        placeholder="À éviter, vieille ville…"
        data-autofocus
      />
    </label>
    <label class="field ref">
      Description
      <textarea bind:value={description} maxlength="5000" rows="3"></textarea>
    </label>
    <!-- Couleur en pastilles rondes, comme celle d'un trajet ou d'un dossier (`.swatches`). -->
    <fieldset class="field ref">
      <legend>Couleur</legend>
      <div class="swatches">
        {#each { length: LEG_COLOR_COUNT } as _, i (i)}
          <label style={`--c: var(${legColorVar(i)})`} title={LEG_COLOR_NAMES[i]}>
            <input
              class="visually-hidden"
              type="radio"
              name="zone-color"
              value={i}
              aria-label={LEG_COLOR_NAMES[i]}
              bind:group={color}
            />
            {#if color === i}<Check size={14} aria-hidden="true" />{/if}
          </label>
        {/each}
      </div>
    </fieldset>
    <!-- Pas de <label> englobant : <output>, lui aussi associable, en deviendrait la cible. -->
    <div class="field ref">
      <span class="opacity-label">
        <label for="zone-opacity">Opacité du remplissage</label>
        <output for="zone-opacity">{percent} %</output>
      </span>
      <input
        id="zone-opacity"
        type="range"
        min={ZONE_OPACITY_MIN * 100}
        max={ZONE_OPACITY_MAX * 100}
        step="5"
        bind:value={percent}
        style={`--c: var(${legColorVar(color)})`}
      />
    </div>
    <!-- Aperçu du remplissage choisi. -->
    <div
      class="preview"
      aria-hidden="true"
      style={`--c: var(${legColorVar(color)}); --o: ${percent}%`}
    ></div>
  </form>
  {#if error}
    <p class="form-error" role="alert">{error}</p>
  {/if}

  {#snippet actions()}
    <button type="button" class="btn btn-ghost" onclick={onClose}>Annuler</button>
    <button type="submit" form="zone-form" class="btn btn-primary" disabled={busy}
      >{start ? 'Enregistrer' : 'Créer la zone'}</button
    >
  {/snippet}
</Modal>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .opacity-label {
    display: flex;
    justify-content: space-between;
  }

  .opacity-label output {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  input[type='range'] {
    width: 100%;
    accent-color: var(--c);
  }

  .preview {
    height: 28px;
    border: 2px solid var(--c);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--c) var(--o), transparent);
  }
</style>
