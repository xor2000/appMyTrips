<script lang="ts">
  import {
    MyMapsImportError,
    parseMyMapsFile,
    type IdeasImportInput,
    type MyMapsImport,
  } from '@mytrips/core';
  import { plural } from '#lib/format.ts';
  import Modal from '../Modal.svelte';

  interface Props {
    /** Dossiers de la liste visée (idées, ou jour) proposés comme destination. */
    groups: { id: string; name: string }[];
    /** Jour visé (libellé affiché) ; sans lui, l'import va dans les idées. */
    day?: { id: string; label: string };
    /** Enregistre l'import (une seule écriture) ; une erreur s'affiche dans la fenêtre. */
    onImport: (payload: IdeasImportInput) => Promise<void>;
    onClose: () => void;
  }

  let { groups, day, onImport, onClose }: Props = $props();

  /** Taille maximale du fichier lu : au-delà, la lecture figerait le navigateur. */
  const MAX_FILE_BYTES = 10 * 1024 * 1024;

  /** Lieux lus dans le fichier (analyse dans le navigateur, code partagé `core`). */
  let parsed = $state.raw<MyMapsImport | null>(null);
  /** Destination : nouveau dossier, racine des idées, ou identifiant d'un dossier existant. */
  let destination = $state<string>('new');
  let groupName = $state('');
  let error = $state<string | null>(null);
  let busy = $state(false);
  /** Lecture en cours : une lecture plus ancienne qui finit après est ignorée. */
  let reading = 0;

  async function chooseFile(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    parsed = null;
    error = null;
    if (!file) return;
    const ticket = ++reading;
    if (file.size > MAX_FILE_BYTES) {
      error = 'Fichier trop gros : 10 Mo au plus.';
      return;
    }
    try {
      const content = await file.text();
      if (ticket !== reading) return;
      parsed = parseMyMapsFile(file.name, content);
      groupName = file.name
        .replace(/\.[^.]+$/, '')
        .trim()
        .slice(0, 200);
    } catch (e) {
      if (ticket !== reading) return;
      error =
        e instanceof MyMapsImportError
          ? e.message
          : `Fichier illisible : ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!parsed) return;
    const name = groupName.trim();
    if (destination === 'new' && !name) {
      error = 'Donnez un nom au nouveau dossier.';
      return;
    }
    const target = day ? { dayId: day.id } : {};
    const payload: IdeasImportInput =
      destination === 'new'
        ? { ...target, newGroup: { name }, places: parsed.places }
        : {
            ...target,
            parentId: destination === 'root' ? null : destination,
            places: parsed.places,
          };
    busy = true;
    error = null;
    try {
      await onImport(payload);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
</script>

<Modal
  title="Importer depuis Google My Maps"
  subtitle={day
    ? `Les lieux du fichier sont ajoutés à la fin de ${day.label}.`
    : 'Les lieux du fichier deviennent des idées, prêtes à être glissées dans un jour.'}
  {onClose}
>
  <form id="mymaps-form" class="form" onsubmit={submit} novalidate>
    <label class="field ref">
      Fichier exporté de My Maps (CSV ou KML)
      <input
        type="file"
        accept=".csv,.kml,.kmz,text/csv,application/vnd.google-earth.kml+xml"
        onchange={chooseFile}
        data-autofocus
      />
    </label>
    <p class="hint">
      Dans My Maps : menu d’un calque › « Exporter les données » › CSV, ou menu de la carte › «
      Exporter au format KML/KMZ » en cochant « Exporter au format .KML au lieu de .KMZ ». Seuls les
      repères ponctuels sont importés (nom, description et données du tableau en notes).
    </p>

    {#if parsed}
      <p class="found" role="status">
        <b>{plural(parsed.places.length, 'lieu trouvé', 'lieux trouvés')}</b>
        {#if parsed.skipped > 0}
          · {plural(parsed.skipped, 'élément ignoré', 'éléments ignorés')} (lignes, zones ou sans coordonnées)
        {/if}
      </p>
      <label class="field ref">
        Importer dans
        <select bind:value={destination} onchange={() => (error = null)}>
          <option value="new">Un nouveau dossier</option>
          <option value="root">{day ? 'Le jour, sans dossier' : 'Les idées, sans dossier'}</option>
          {#each groups as g (g.id)}
            <option value={g.id}>Dossier « {g.name} »</option>
          {/each}
        </select>
      </label>
      {#if destination === 'new'}
        <label class="field ref">
          Nom du nouveau dossier
          <input type="text" bind:value={groupName} maxlength="200" />
        </label>
      {/if}
    {/if}
  </form>
  {#if error}
    <p class="form-error" role="alert">{error}</p>
  {/if}

  {#snippet actions()}
    <button type="button" class="btn btn-ghost" onclick={onClose}>Annuler</button>
    <button type="submit" form="mymaps-form" class="btn btn-primary" disabled={!parsed || busy}
      >Importer</button
    >
  {/snippet}
</Modal>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .hint,
  .found {
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }

  .found b {
    color: var(--fg);
  }
</style>
