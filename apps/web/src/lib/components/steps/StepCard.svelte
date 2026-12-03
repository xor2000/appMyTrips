<script lang="ts">
  import { STEP_TYPE_INFO, type ScheduledItem, type Step } from '@mytrips/core';
  import { untrack } from 'svelte';
  import Clock from 'lucide-svelte/icons/clock';
  import Hourglass from 'lucide-svelte/icons/hourglass';
  import Lock from 'lucide-svelte/icons/lock';
  import { formatDuration, formatKm, openingLabel } from '#lib/format.ts';
  import type { OpeningAlert } from '#lib/trips/dayViews.ts';
  import { contextMenuKey, type MenuPoint } from '#lib/steps/contextMenu.ts';
  import { endDrag, startDrag } from '#lib/steps/dnd.svelte.ts';
  import { GROUP_ICON, STEP_ICONS } from '#lib/steps/icons.ts';

  interface Props {
    step: Step;
    /** Numéro affiché sur la carte, s'il y en a un. */
    label?: string | null;
    canEdit: boolean;
    highlighted: boolean;
    onEdit: (step: Step) => void;
    /** Clic droit, touche Menu ou Maj+F10 : menu contextuel (Modifier, Supprimer, Déplacer…). */
    onContextMenu: (step: Step, point: MenuPoint) => void;
    /** Horaires calculés par le moteur (absents hors d'un jour). */
    time?: ScheduledItem | null;
    /** Variante compacte (colonne des idées) : moins haute. */
    dense?: boolean;
    /** Lieu fermé ou visite hors des horaires d'ouverture. */
    opening?: OpeningAlert | null;
    /** « Déplacer au jour N » d'un lieu fermé ce jour. */
    onMoveToDay?: (step: Step, dayId: string) => void;
  }

  let {
    step,
    label = null,
    canEdit,
    highlighted,
    onEdit,
    onContextMenu,
    time = null,
    dense = false,
    opening = null,
    onMoveToDay,
  }: Props = $props();

  const info = $derived(step.type ? STEP_TYPE_INFO[step.type] : null);
  const late = $derived(
    time?.issues.reduce((t, i) => t + (i.kind === 'conflict' ? i.lateMin : 0), 0) ?? 0,
  );

  /*
   * Pulsation du liseré rouge : seulement quand un conflit apparaît sur la carte affichée (une
   * modification), pas à chaque affichage d'une carte déjà en conflit (changement de jour).
   */
  let pulse = $state(false);
  let wasLate = untrack(() => late > 0);
  $effect(() => {
    const isLate = late > 0;
    if (isLate && !wasLate) pulse = true;
    if (!isLate) pulse = false;
    wasLate = isLate;
  });
  /** Horaires affichés à droite : début mis en avant, fin dessous. */
  const clock = $derived.by(() => {
    if (!time || step.kind === 'group') return null;
    const offset = time.end.dayOffset > 0 ? ` (+${time.end.dayOffset} j)` : '';
    return { start: time.start.time, end: `${time.end.time}${offset}` };
  });
  const Icon = $derived(
    step.type ? STEP_ICONS[step.type] : step.kind === 'group' ? GROUP_ICON : null,
  );
</script>

{#if time && time.freeBeforeMin >= 5}
  <p class="free" data-testid="free-time">
    <Hourglass size={14} aria-hidden="true" />
    {formatDuration(time.freeBeforeMin)} de temps libre
  </p>
{/if}
<div
  class="card"
  class:dense
  class:highlighted
  class:conflict={late > 0}
  class:pulse
  data-testid="step-card"
  data-step-id={step.id}
  role="listitem"
  draggable={canEdit ? 'true' : 'false'}
  style={`--c: var(${info?.color ?? '--type-transport'})`}
  ondragstart={(e) => startDrag(e, step.id, step.kind)}
  ondragend={endDrag}
  oncontextmenu={(e) => {
    e.preventDefault();
    onContextMenu(step, { x: e.clientX, y: e.clientY });
  }}
>
  <div
    class="box"
    onanimationend={(e) => {
      if (e.animationName.endsWith('conflict-pulse')) pulse = false;
    }}
  >
    <button
      type="button"
      class="main"
      title={dense ? step.name : undefined}
      onclick={() => onEdit(step)}
      onkeydown={(e) => {
        const point = contextMenuKey(e);
        if (point) onContextMenu(step, point);
      }}
    >
      <span class="icon">
        {#if Icon}<Icon size={15} />{/if}
        {#if label}<span class="label">{label}</span>{/if}
      </span>
      <!-- Une seule ligne : nom, type et durée, pastilles (le nom accessible garde la forme
           « nom type… »), puis l'horaire à droite. -->
      <span class="text">
        <span class="name">{step.name}</span>
        <!-- Variante compacte : nom seul à l'écran, comme une liste My Maps ; type et durée gardés
             pour les lecteurs d'écran. -->
        <span class="meta" class:visually-hidden={dense}>
          {#if step.kind === 'group'}
            Dossier
          {:else}
            {info?.label ?? 'Étape'} · {formatDuration(step.durationMin)} sur place
          {/if}
        </span>
        <span class="pills">
          {#if late > 0}
            <span class="chip late">Conflit +{formatDuration(late)}</span>
          {/if}
          {#if opening}
            <span
              class="chip"
              class:late={opening.status.kind === 'closed_day'}
              class:outside={opening.status.kind !== 'closed_day'}
              data-testid="opening-alert">{openingLabel(opening.status)}</span
            >
          {/if}
          {#if step.fixedStart}
            <span class="chip fixed" title="Heure fixe"><Lock size={10} />{step.fixedStart}</span>
          {/if}
          {#if step.gpx}
            <span class="chip gpx">GPX {formatKm(step.gpx.stats.distanceM)}</span>
            {#if step.gpx.stats.ascentM !== null}
              <span class="chip gpx">D+ {step.gpx.stats.ascentM} m</span>
            {/if}
          {/if}
          {#if step.bookingRef}
            <span class="chip booking">Résa {step.bookingRef}</span>
          {/if}
        </span>
      </span>
      {#if clock}
        <!-- Horaire sur une ligne : début en gras, puis fin. Texte lu : « début → fin ». -->
        <span class="clock">
          <span class="visually-hidden">{clock.start} → {clock.end}</span>
          <span class="start" data-testid="step-start" aria-hidden="true">{clock.start}</span>
          <span class="end" aria-hidden="true">→ {clock.end}</span>
          <!-- Variante compacte : début et fin en gras, puis l'horloge à droite. -->
          {#if dense}
            <span class="clock-icon" data-testid="clock-icon" aria-hidden="true"
              ><Clock size={12} /></span
            >
          {/if}
        </span>
      {/if}
    </button>
  </div>
  {#if canEdit && opening?.moveTo && onMoveToDay}
    {@const target = opening.moveTo}
    <!-- Hors du bouton principal (pas de bouton dans un bouton). -->
    <div class="move">
      <button type="button" class="move-btn" onclick={() => onMoveToDay(step, target.dayId)}
        >Déplacer au {target.label}</button
      >
    </div>
  {/if}
</div>

<style>
  /* Main au survol, comme sur les trajets : un clic ouvre le lieu (le glisser reste possible). */
  .card {
    cursor: pointer;
  }

  .box {
    position: relative;
    display: flex;
    align-items: stretch;
    min-width: 0;
    border: var(--card-edge) solid var(--line);
    border-radius: var(--card-radius);
    background: color-mix(in srgb, var(--c) var(--card-tint), var(--surface));
    box-shadow: 0 2px 0 color-mix(in srgb, var(--c) var(--card-lift), transparent);
    transition:
      box-shadow 0.15s,
      border-color var(--dur-fast);
  }

  /* Survol : le filet prend la couleur du type ; la carte ne bouge pas. */
  .card:hover .box {
    border-color: color-mix(in srgb, var(--c) 45%, var(--line));
  }

  /* Conflit : liseré rouge ; à son apparition, deux ondes partent du liseré pour attirer l'œil. */
  .card.conflict .box {
    box-shadow: 0 0 0 2px var(--bad);
  }

  .card.conflict.pulse .box {
    animation: conflict-pulse 0.7s cubic-bezier(0.33, 1, 0.68, 1) 2;
  }

  /* L'onde démarre au-delà du liseré (3 px), reste visible puis s'éteint vers 70 %. */
  @keyframes conflict-pulse {
    0% {
      box-shadow:
        0 0 0 2px var(--bad),
        0 0 0 3px color-mix(in srgb, var(--bad) 50%, transparent);
    }

    70%,
    100% {
      box-shadow:
        0 0 0 2px var(--bad),
        0 0 0 10px color-mix(in srgb, var(--bad) 0%, transparent);
    }
  }

  /* Mise en évidence sans déplacement : un liseré seulement (rien ne bouge au survol). */
  .card.highlighted .box {
    box-shadow: 0 0 0 2px var(--c);
  }

  /* Temps libre : pastille verte centrée sur la ligne de la timeline (fond plein qui la masque). */
  .free {
    align-self: center;
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    margin: 3px 0;
    padding: 1px var(--space-3);
    border: 1.5px dashed var(--ok);
    border-radius: var(--radius-pill);
    background: var(--ok-soft);
    color: var(--ok);
    font: 700 12px var(--font-display);
  }

  /* Le sablier se retourne au survol : le temps libre s'écoule. */
  .free > :global(svg) {
    transition: transform 0.6s var(--ease-out);
  }

  .free:hover > :global(svg) {
    transform: rotate(180deg);
  }

  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 5px var(--space-3) 5px 6px;
    border: 0;
    background: transparent;
    color: var(--fg);
    text-align: left;
    cursor: inherit;
    /* Le contour du focus clavier suit les coins de la carte. */
    border-radius: inherit;
  }

  /*
   * Variante compacte (idées), inspirée des listes de Google My Maps : lignes fines sans cadre,
   * icône colorée sans pastille, nom seul ; fond léger au survol et pour la mise en évidence.
   */
  /*
   * `--row-bg` : fond de la liste qui porte la ligne (timeline, dossier), pour que la ligne
   * pointillée ne traverse pas la ligne d'étape ; transparent ailleurs (idées).
   */
  .dense .box {
    border-color: transparent;
    border-radius: var(--radius-sm);
    background: var(--row-bg, transparent);
    box-shadow: none;
    transition: background-color 0.12s;
  }

  .dense .box:hover,
  .card.dense.highlighted .box {
    background: color-mix(in srgb, var(--fg) 7%, var(--row-bg, transparent));
    box-shadow: none;
  }

  .dense .main {
    gap: 6px;
    padding: 1px var(--space-2) 1px 2px;
  }

  .dense .icon {
    width: 20px;
    height: 20px;
    background: transparent;
    color: var(--c);
  }

  .dense .name {
    font: 500 13px var(--font-body);
  }

  .card.dense.highlighted .name {
    font-weight: 700;
  }

  /* Variante compacte d'un jour : début et fin en gras puis horloge, sans filet. */
  .dense .clock {
    align-items: center;
    padding-left: 0;
    border-left: 0;
  }

  .clock-icon {
    display: inline-flex;
    color: var(--muted);
  }

  .dense .start,
  .dense .end {
    font: 700 12px var(--font-mono);
    color: var(--fg);
  }

  .icon {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: var(--icon-radius);
    background: color-mix(in srgb, var(--c) var(--icon-tint), transparent);
    color: color-mix(in srgb, var(--c) var(--icon-ink), var(--on-type));
    transition: background-color var(--dur-fast);
  }

  /* Survol de la carte : la tuile se colore un peu plus et le pictogramme s'incline, comme un
     onglet de carnet qu'on effleure (seule l'icône bouge, jamais la carte). */
  .icon > :global(svg) {
    transition: transform var(--dur-pop) var(--ease-pop);
  }

  .card:not(.dense):hover .icon {
    background: color-mix(in srgb, var(--c) calc(var(--icon-tint) + 10%), transparent);
  }

  .card:hover .icon > :global(svg) {
    transform: rotate(-10deg) scale(1.14);
  }

  .label {
    position: absolute;
    top: -6px;
    right: -6px;
    min-width: 18px;
    height: 18px;
    padding: 0 4px;
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--fg);
    font: 700 11px/18px var(--font-display);
    text-align: center;
    box-shadow: var(--shadow-card);
  }

  /*
   * Une ligne d'ordinaire : le type et la durée cèdent leur place d'abord. Quand le nom et les
   * pastilles ne tiennent plus ensemble, les pastilles passent sous le nom plutôt que de le
   * tronquer (le type, de base nulle, ne déclenche jamais ce passage à la ligne).
   */
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 6px;
    white-space: nowrap;
  }

  .name {
    flex: 0 1 auto;
    min-width: 3em;
    overflow: hidden;
    font: 700 13.5px var(--font-display);
    text-overflow: ellipsis;
  }

  .pills {
    flex: none;
    display: flex;
    gap: var(--space-1);
    align-self: center;
  }

  .pills:empty {
    display: none;
  }

  .clock {
    flex: none;
    display: flex;
    align-items: baseline;
    gap: 4px;
    padding-left: var(--space-2);
    border-left: 1.5px solid color-mix(in srgb, var(--c) 25%, var(--line));
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .start {
    font: 700 13.5px var(--font-mono);
    color: var(--fg);
  }

  .card.conflict .start {
    color: var(--bad);
  }

  .end {
    font: 500 11px var(--font-mono);
    color: var(--muted);
    white-space: nowrap;
  }

  /* Le type et la durée prennent la place restante, jusqu'à leur longueur, et cèdent avant le nom. */
  .meta {
    flex: 1 1000 0;
    min-width: 0;
    max-width: max-content;
    overflow: hidden;
    font-size: 12px;
    color: var(--muted);
    text-overflow: ellipsis;
  }

  .chip {
    padding: 1px 7px;
    border-radius: 6px;
    font-size: 10.5px;
  }

  .gpx {
    background: var(--ok-soft);
    color: var(--ok);
  }

  .late {
    background: var(--bad-soft);
    color: var(--bad);
  }

  .outside {
    background: var(--warn-soft);
    color: var(--warn);
  }

  .move {
    display: flex;
    justify-content: flex-end;
    margin-top: 2px;
  }

  .move-btn {
    padding: 1px var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--bad-soft);
    color: var(--bad);
    font: 700 11px var(--font-display);
    cursor: pointer;
  }

  .fixed {
    gap: 3px;
    background: color-mix(in srgb, var(--type-air) 16%, transparent);
    color: var(--type-air);
  }

  .booking {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }
</style>
