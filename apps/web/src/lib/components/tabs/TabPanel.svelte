<script lang="ts">
  import type { Snippet } from 'svelte';
  import { panelId, tabId } from './Tabs.svelte';

  /**
   * Panneau d'un onglet (`Tabs`) : toujours monté, masqué hors de l'onglet actif (les saisies sont
   * gardées) ; apparition en fondu discret.
   */
  interface Props {
    id: string;
    active: string;
    idPrefix: string;
    children: Snippet;
  }

  let { id, active, idPrefix, children }: Props = $props();
</script>

<div
  class="tab-panel"
  role="tabpanel"
  id={panelId(idPrefix, id)}
  aria-labelledby={tabId(idPrefix, id)}
  hidden={id !== active}
>
  {@render children()}
</div>

<style>
  .tab-panel:not([hidden]) {
    animation: tab-in 0.18s ease;
  }

  @keyframes tab-in {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tab-panel:not([hidden]) {
      animation: none;
    }
  }
</style>
