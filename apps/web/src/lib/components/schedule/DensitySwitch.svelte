<script lang="ts">
  import Rows2 from 'lucide-svelte/icons/rows-2';
  import TextAlignJustify from 'lucide-svelte/icons/text-align-justify';
  import { DENSITIES, type DensityId } from '#lib/density.ts';

  interface Props {
    value: DensityId;
    onChange: (id: DensityId) => void;
  }

  let { value, onChange }: Props = $props();

  const icons = { normal: Rows2, compact: TextAlignJustify };
</script>

<!-- Taille des lieux de la journée, sous la barre du temps (lib/density.ts). -->
<div class="switch" role="group" aria-label="Taille des lieux">
  {#each DENSITIES as density (density.id)}
    {@const Icon = icons[density.id]}
    <button type="button" aria-pressed={value === density.id} onclick={() => onChange(density.id)}
      ><Icon size={13} aria-hidden="true" />{density.label}</button
    >
  {/each}
</div>

<style>
  .switch {
    flex: none;
    /* À droite, même sans légende à côté. */
    margin-left: auto;
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  button {
    display: inline-flex;
    align-items: center;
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

  button:hover {
    color: var(--fg);
  }

  button[aria-pressed='true'] {
    background: var(--surface);
    color: var(--accent-strong);
    box-shadow: var(--shadow-card);
  }
</style>
