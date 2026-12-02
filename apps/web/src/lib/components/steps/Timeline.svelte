<script lang="ts">
  import type { ScheduledItem, Step, StayItem, TimelineItem } from '@mytrips/core';
  import type { Snippet } from 'svelte';
  import type { MenuPoint } from '#lib/steps/contextMenu.ts';
  import type { OpeningAlert } from '#lib/trips/dayViews.ts';
  import type { DropTarget } from '#lib/steps/dnd.svelte.ts';
  import DropZone from './DropZone.svelte';
  import GroupCard from './GroupCard.svelte';
  import StayCard from './StayCard.svelte';
  import StepCard from './StepCard.svelte';

  interface Props {
    items: TimelineItem[];
    /** Numéros de carte par clé d'étape. */
    labels: Map<string, string>;
    canEdit: boolean;
    highlighted: string | null;
    onEdit: (step: Step) => void;
    onEditStay?: (item: StayItem) => void;
    onContextMenu: (step: Step, point: MenuPoint) => void;
    onDrop: (stepId: string, target: DropTarget) => void;
    /** Rendu après chaque point de passage (clé d'étape ou de séjour) : tuile de trajet. */
    after?: Snippet<[string]>;
    /** Horaires calculés, par clé d'étape. */
    times?: Map<string, ScheduledItem>;
    /** Alertes d'ouverture, par clé d'étape. */
    opening?: Map<string, OpeningAlert>;
    /** « Déplacer au jour N » d'un lieu fermé ce jour. */
    onMoveToDay?: (step: Step, dayId: string) => void;
    /** Taille « Compact » : étapes et dossiers au format des idées (trajets et temps libre gardés). */
    dense?: boolean;
  }

  let {
    items,
    labels,
    canEdit,
    highlighted,
    onEdit,
    onEditStay = () => {},
    onContextMenu,
    onDrop,
    after,
    times = new Map(),
    opening = new Map(),
    onMoveToDay,
    dense = false,
  }: Props = $props();

  /** Étapes et dossiers à la racine du jour (sans les séjours), dans l'ordre. */
  const roots = $derived(
    items.filter((i) => i.kind !== 'stay').map((i) => (i.kind === 'step' ? i.step : i.group)),
  );

  /** Index de dépôt avant la racine n°`i`, sans compter l'élément déplacé. */
  function rootIndex(stepId: string, i: number) {
    return roots.slice(0, i).filter((s) => s.id !== stepId).length;
  }

  function rootPosition(item: TimelineItem) {
    return roots.findIndex((s) => s.id === item.key);
  }
</script>

{#if items.length === 0}
  <div class="empty">
    <p>Aucune étape pour ce jour.</p>
    {#if canEdit}
      <p class="muted">
        Ajoutez un lieu avec le bouton « Ajouter un lieu » de la carte, ou glissez ici une idée, une
        étape d’un autre jour ou un fichier GPX.
      </p>
      <DropZone
        label="Déposer dans ce jour"
        onDrop={(id) => onDrop(id, { parentId: null, index: 0 })}
      />
    {/if}
  </div>
{:else}
  <div class="timeline" class:editable={canEdit} role="list">
    {#each items as item (item.key)}
      {#if item.kind === 'stay'}
        {#if item.edge === 'end' && canEdit}
          <DropZone
            label="Déposer à la fin du jour"
            onDrop={(id) => onDrop(id, { parentId: null, index: rootIndex(id, roots.length) })}
          />
        {/if}
        <StayCard {item} highlighted={highlighted === item.key} onEdit={onEditStay} />
        {@render after?.(item.key)}
      {:else}
        {#if canEdit}
          <DropZone
            label="Déposer ici"
            onDrop={(id) =>
              onDrop(id, { parentId: null, index: rootIndex(id, rootPosition(item)) })}
          />
        {/if}
        {#if item.kind === 'step'}
          <StepCard
            step={item.step}
            label={labels.get(item.step.id) ?? null}
            {canEdit}
            {dense}
            highlighted={highlighted === item.step.id}
            time={times.get(item.step.id) ?? null}
            opening={opening.get(item.step.id) ?? null}
            {onMoveToDay}
            {onEdit}
            {onContextMenu}
          />
          {@render after?.(item.step.id)}
        {:else}
          <GroupCard
            {item}
            {labels}
            {canEdit}
            {highlighted}
            {onEdit}
            {onContextMenu}
            {after}
            {times}
            {opening}
            {onMoveToDay}
            {dense}
            onDropInto={(id, index) => onDrop(id, { parentId: item.group.id, index })}
          />
          <!-- Comme pour une étape : le trajet vers la suite se place entre le dossier et elle. -->
          {@const last = item.children.at(-1)}
          {#if last}
            {@render after?.(last.id)}
          {/if}
        {/if}
      {/if}
    {/each}
    {#if canEdit && !items.some((i) => i.kind === 'stay' && i.edge === 'end')}
      <DropZone
        label="Déposer à la fin du jour"
        onDrop={(id) => onDrop(id, { parentId: null, index: rootIndex(id, roots.length) })}
      />
    {/if}
  </div>
{/if}

<style>
  /*
   * Ligne de la timeline au milieu des cartes : visible entre les étapes (zones de dépôt
   * transparentes), masquée par les cartes et les tuiles de trajet, centrées dessus.
   */
  .timeline {
    /* Fond des lignes compactes : masque la ligne pointillée sous elles (voir StepCard). */
    --row-bg: var(--surface);
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
  }

  .timeline::before {
    content: '';
    position: absolute;
    z-index: -1;
    top: var(--space-4);
    bottom: var(--space-4);
    left: 50%;
    border-left: 2px dashed var(--line);
  }

  /*
   * En édition, une zone de dépôt (--space-2) précède chaque étape, donc suit chaque trajet : le
   * trajet reçoit la même hauteur en plus au-dessus pour rester centré entre les deux étapes.
   */
  .timeline.editable {
    --leg-offset: var(--space-2);
  }

  .empty {
    padding: var(--space-6);
    border: 2px dashed var(--line);
    border-radius: var(--radius-lg);
    text-align: center;
  }

  .empty p {
    margin: 0;
  }

  .muted {
    margin-top: var(--space-1) !important;
    color: var(--muted);
    font-size: 13px;
  }
</style>
