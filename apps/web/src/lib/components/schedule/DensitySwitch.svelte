<script lang="ts">
  import type { Snippet } from 'svelte';
  import Rows2 from 'lucide-svelte/icons/rows-2';
  import TextAlignJustify from 'lucide-svelte/icons/text-align-justify';
  import { DENSITIES, type DensityId } from '#lib/density.ts';

  interface Props {
    value: DensityId;
    onChange: (id: DensityId) => void;
    /**
     * Outils du jour (Google My Maps, nouveau dossier) dans le même encart, après un filet. Leurs
     * boutons prennent la classe `tool`.
     */
    children?: Snippet;
  }

  let { value, onChange, children }: Props = $props();

  const icons = { normal: Rows2, compact: TextAlignJustify };
</script>

<!-- Taille des lieux de la journée et outils du jour, sous la barre du temps (lib/density.ts). -->
<div class="switch">
  <div class="sizes" role="group" aria-label="Taille des lieux">
    {#each DENSITIES as density (density.id)}
      {@const Icon = icons[density.id]}
      <button type="button" aria-pressed={value === density.id} onclick={() => onChange(density.id)}
        ><Icon size={13} aria-hidden="true" />{density.label}</button
      >
    {/each}
  </div>
  {#if children}
    <span class="sep" aria-hidden="true"></span>
    {@render children()}
  {/if}
</div>

<style>
  .switch {
    flex: none;
    /* À droite, même sans légende à côté. */
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .sizes {
    display: inline-flex;
    gap: 2px;
  }

  .sep {
    width: 1px;
    height: 16px;
    margin: 0 3px;
    background: var(--line);
  }

  button,
  .switch :global(.tool) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    height: 24px;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: calc(var(--radius-sm) - 2px);
    background: transparent;
    color: var(--muted);
    font: 600 11.5px var(--font-display);
    cursor: pointer;
  }

  /* Outils à icône seule : carrés, à la couleur d'accent. */
  .switch :global(.tool) {
    width: 26px;
    padding: 0;
    color: var(--accent-strong);
  }

  button:hover,
  .switch :global(.tool:hover) {
    color: var(--fg);
    background: var(--surface);
  }

  button[aria-pressed='true'] {
    background: var(--surface);
    color: var(--accent-strong);
    box-shadow: var(--shadow-card);
  }
</style>
