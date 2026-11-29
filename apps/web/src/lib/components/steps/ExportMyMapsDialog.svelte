<script lang="ts">
  import FileDown from 'lucide-svelte/icons/file-down';
  import Info from 'lucide-svelte/icons/info';
  import { DEFAULT_EXPORT_OPTIONS, type MyMapsExportOptions } from '#lib/mymaps/export.ts';
  import Modal from '../Modal.svelte';

  interface Props {
    /** Ce qui est exporté : « Samedi 12 juillet · 7 lieux ». */
    subtitle: string;
    fileName: string;
    /** Option des tracés de trajets (un jour ; pas les idées). */
    withLegs: boolean;
    /** Construit et télécharge le fichier ; une erreur s'affiche dans la fenêtre. */
    onExport: (options: MyMapsExportOptions) => Promise<void> | void;
    onClose: () => void;
  }

  let { subtitle, fileName, withLegs, onExport, onClose }: Props = $props();

  let legs = $state(DEFAULT_EXPORT_OPTIONS.legs);
  let details = $state(DEFAULT_EXPORT_OPTIONS.details);
  let colors = $state(DEFAULT_EXPORT_OPTIONS.colors);
  let numbered = $state(DEFAULT_EXPORT_OPTIONS.numbered);
  let error = $state<string | null>(null);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    error = null;
    try {
      await onExport({ legs: withLegs && legs, details, colors, numbered });
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }
</script>

<Modal title="Exporter vers Google My Maps" {subtitle} {onClose}>
  <form id="mymaps-export" class="form" onsubmit={submit} novalidate>
    {#if withLegs}
      <label class="option">
        <input type="checkbox" bind:checked={legs} />
        <span><b>Tracés des trajets</b><small>Lignes dans la couleur de chaque trajet</small></span>
      </label>
    {/if}
    <label class="option">
      <input type="checkbox" bind:checked={details} />
      <span
        ><b>Description détaillée</b><small>Horaire, durée, adresse, réservation, notes</small
        ></span
      >
    </label>
    <label class="option">
      <input type="checkbox" bind:checked={colors} />
      <span><b>Couleur selon la catégorie</b><small>Musée, restaurant, randonnée…</small></span>
    </label>
    <label class="option">
      <input type="checkbox" bind:checked={numbered} />
      <span><b>Numéroter dans l’ordre</b><small>« 1. Nom du lieu », « 2. … »</small></span>
    </label>
    <p class="file">
      <Info size={15} aria-hidden="true" />
      <span
        >Fichier <code>{fileName}</code>. Dans My Maps : « Ajouter un calque » › « Importer ».</span
      >
    </p>
    {#if error}
      <p class="form-error" role="alert">{error}</p>
    {/if}
  </form>

  {#snippet actions()}
    <button type="button" class="btn btn-ghost" onclick={onClose}>Annuler</button>
    <button type="submit" form="mymaps-export" class="btn btn-primary"
      ><FileDown size={15} aria-hidden="true" />Télécharger le KML</button
    >
  {/snippet}
</Modal>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .option {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    font-size: 13px;
    cursor: pointer;
  }

  .option input {
    margin-top: 3px;
    accent-color: var(--accent);
  }

  .option span {
    display: flex;
    flex-direction: column;
  }

  .option small {
    font-size: 12px;
    color: var(--muted);
  }

  .file {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--accent-soft);
    color: var(--accent-strong);
    font-size: 12px;
  }

  .file code {
    font-family: var(--font-mono);
  }
</style>
