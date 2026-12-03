<script lang="ts">
  import type { DaySummary } from '@mytrips/core';
  import type { Snippet } from 'svelte';
  import TriangleAlert from 'lucide-svelte/icons/triangle-alert';
  import { formatDuration, plural } from '#lib/format.ts';

  interface Props {
    summary: DaySummary;
    canEdit: boolean;
    onReorganize: () => void;
    /** Contenu placé juste sous la barre, à droite de la légende (taille des lieux). */
    aside?: Snippet;
    /** Lieux fermés ce jour et visites hors des horaires d'ouverture. */
    opening?: { closed: number; outside: number };
  }

  let { summary, canEdit, onReorganize, aside, opening }: Props = $props();

  const total = $derived(
    Math.max(1, summary.onSiteMin + summary.travelMin + summary.freeMin + summary.overrunMin),
  );
  const segments = $derived(
    [
      { key: 'site', label: 'Sur place', min: summary.onSiteMin },
      { key: 'travel', label: 'Trajets', min: summary.travelMin },
      { key: 'free', label: 'Libre', min: summary.freeMin },
      { key: 'overrun', label: 'Dépassement', min: summary.overrunMin },
    ].filter((s) => s.min > 0),
  );
  const problems = $derived(
    [
      summary.overrunMin > 0 && `Dépasse la journée de ${formatDuration(summary.overrunMin)}`,
      summary.conflictCount > 0 && plural(summary.conflictCount, 'conflit'),
      opening && opening.closed > 0 && plural(opening.closed, 'lieu fermé', 'lieux fermés'),
      opening &&
        opening.outside > 0 &&
        plural(opening.outside, 'horaire d’ouverture dépassé', 'horaires d’ouverture dépassés'),
    ].filter((p): p is string => typeof p === 'string'),
  );
  const fixable = $derived(summary.overrunMin > 0 || summary.conflictCount > 0);
</script>

{#if segments.length > 0}
  <div
    class="bar"
    role="img"
    aria-label={segments.map((s) => `${s.label} ${formatDuration(s.min)}`).join(' · ')}
  >
    {#each segments as s (s.key)}
      <span
        class={`segment ${s.key}`}
        style={`flex-grow: ${s.min / total}`}
        title={`${s.label} : ${formatDuration(s.min)}`}
      ></span>
    {/each}
  </div>
{/if}
{#if segments.length > 0 || aside}
  <div class="under" data-testid="day-under-bar">
    {#if segments.length > 0}
      <!-- Légende chiffrée (la barre porte déjà le même texte pour les lecteurs d'écran). -->
      <p class="legend" data-testid="day-legend" aria-hidden="true">
        {#each segments as s (s.key)}
          <span class={`key ${s.key}`}>{s.label.toLowerCase()} {formatDuration(s.min)}</span>
        {/each}
      </p>
    {/if}
    {@render aside?.()}
  </div>
{/if}

{#if problems.length > 0}
  <div class="banner" role="status">
    <TriangleAlert size={16} aria-hidden="true" />
    <span class="text">{problems.join(' · ')}</span>
    {#if canEdit && fixable}
      <button type="button" class="fix" onclick={onReorganize}>Réorganiser</button>
    {/if}
  </div>
{/if}

<style>
  /* La journée se dessine de gauche à droite à l'affichage du jour. */
  .bar {
    display: flex;
    height: 8px;
    border-radius: var(--radius-pill);
    overflow: hidden;
    background: var(--bg);
    animation: bar-draw 0.6s var(--ease-out) both;
  }

  @keyframes bar-draw {
    from {
      clip-path: inset(0 100% 0 0 round 999px);
    }

    to {
      clip-path: inset(0 0 0 0 round 999px);
    }
  }

  /* Une étape ajoutée ou une durée changée : les parts glissent vers leur nouvelle taille. */
  .segment {
    flex-basis: 0;
    min-width: 4px;
    transition: flex-grow 0.45s var(--ease-out);
  }

  /* Légende à gauche, contenu ajouté (taille des lieux) à droite. */
  .under {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .legend {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    margin: 0;
    font-size: 11px;
    color: var(--muted);
  }

  .key::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: var(--space-1);
    border-radius: 2px;
    background: var(--c);
  }

  /* Couleurs de la maquette : sur place sarcelle, trajets orange, libre vert, dépassement rouge. */
  .site {
    --c: var(--accent);
    background: var(--c);
  }

  .travel {
    --c: var(--type-food);
    background: var(--c);
  }

  .free {
    --c: var(--ok);
    background: var(--c);
  }

  .overrun {
    --c: var(--bad);
    background: var(--c);
  }

  .key {
    background: none;
  }

  .banner {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--warn-soft);
    color: var(--warn-strong);
    font-size: 12.5px;
    font-weight: 600;
  }

  /* L'icône garde l'ambre vif, repère de l'alerte. */
  .banner :global(svg) {
    flex: none;
    color: var(--warn);
  }

  .text {
    flex: 1;
  }

  .fix {
    flex: none;
    padding: var(--space-1) var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--warn-strong);
    color: var(--on-warn);
    font: 700 12px var(--font-display);
    cursor: pointer;
    transition:
      background-color 0.15s,
      transform 0.05s;
  }

  /* Survol plus foncé (un éclaircissement réduisait le contraste du texte blanc). */
  .fix:hover {
    background: color-mix(in srgb, var(--warn-strong) 85%, var(--fg));
  }

  .fix:active {
    transform: translateY(1px);
  }
</style>
