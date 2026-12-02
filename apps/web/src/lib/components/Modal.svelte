<script lang="ts">
  import X from 'lucide-svelte/icons/x';
  import { onMount, type Snippet } from 'svelte';

  interface Props {
    title: string;
    /** Phrase sous le titre (comme la maquette), qui décrit la fenêtre. */
    subtitle?: string | null;
    /** Masquée sans être fermée (ex. le temps de choisir une position sur la carte). */
    hidden?: boolean;
    /** `alertdialog` pour une confirmation. */
    role?: 'dialog' | 'alertdialog';
    /** Fenêtre large (980 px), pour un formulaire en deux colonnes. */
    wide?: boolean;
    /** Fenêtre moyenne (720 px). */
    medium?: boolean;
    /**
     * Contenu de hauteur variable (fiche « Informations ») : fenêtre ancrée en haut (l'en-tête ne
     * bouge pas quand la hauteur change) ; seul le contenu défile, en-tête et actions restent
     * visibles.
     */
    steady?: boolean;
    /** Élément à gauche du titre (ex. icône du type de lieu). */
    lead?: Snippet;
    /** Sous-titre mis en forme, à la place du texte `subtitle`. */
    subtitleContent?: Snippet;
    /** Sous le titre et le sous-titre (ex. actions de l'en-tête). */
    headExtra?: Snippet;
    onClose: () => void;
    children: Snippet;
    actions?: Snippet;
  }

  let {
    title,
    subtitle = null,
    hidden = false,
    role = 'dialog',
    wide = false,
    medium = false,
    steady = false,
    lead,
    subtitleContent,
    headExtra,
    onClose,
    children,
    actions,
  }: Props = $props();

  const titleId = `modal-${Math.random().toString(36).slice(2)}`;
  const subtitleId = `${titleId}-sub`;
  let panel: HTMLDivElement;

  onMount(() => {
    // Focus sur le champ désigné (`data-autofocus`), sinon sur le premier champ (ou bouton) du
    // contenu, sinon des actions : pas sur la croix.
    (
      panel.querySelector<HTMLElement>('.content [data-autofocus]') ??
      panel.querySelector<HTMLElement>(
        '.content :is(input, select, textarea, button), .actions :is(input, select, textarea, button)',
      )
    )?.focus();
  });

  function onKeydown(event: KeyboardEvent) {
    // Échap déjà traité ailleurs (ex. abandon du choix sur la carte, qui réaffiche la fenêtre).
    if (event.key === 'Escape' && !hidden && !event.defaultPrevented) onClose();
  }
</script>

<svelte:window onkeydown={onKeydown} />

<!-- Fenêtre façon maquette de référence : fond assombri et flouté, en-tête avec croix. -->
<div class="backdrop" class:steady {hidden}>
  <div
    class="panel"
    class:wide
    class:medium
    class:steady
    {role}
    aria-modal="true"
    aria-labelledby={titleId}
    aria-describedby={subtitle || subtitleContent ? subtitleId : undefined}
    bind:this={panel}
  >
    <div class="head">
      {#if lead}{@render lead()}{/if}
      <div class="titles">
        <h2 id={titleId}>{title}</h2>
        {#if subtitleContent}
          <p id={subtitleId} class="subtitle">{@render subtitleContent()}</p>
        {:else if subtitle}
          <p id={subtitleId} class="subtitle">{subtitle}</p>
        {/if}
        {#if headExtra}{@render headExtra()}{/if}
      </div>
      <button type="button" class="icon-btn" aria-label="Fermer la fenêtre" onclick={onClose}>
        <X size={18} />
      </button>
    </div>
    <div class="content">{@render children()}</div>
    {#if actions}
      <div class="actions">{@render actions()}</div>
    {/if}
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 18px;
    background: var(--scrim);
    backdrop-filter: blur(3px);
    animation: fade 0.15s ease;
  }

  .backdrop[hidden] {
    display: none;
  }

  .panel {
    width: min(480px, 100%);
    max-height: calc(100dvh - 36px);
    overflow: auto;
    display: flex;
    flex-direction: column;
    border-radius: var(--radius-lg);
    background: var(--surface);
    box-shadow: var(--shadow-modal);
    animation: rise 0.18s ease;
  }

  .panel.wide {
    width: min(980px, 100%);
  }

  .panel.medium {
    width: min(720px, 100%);
  }

  /* Ancrée en haut : un changement de hauteur ne déplace que le bas de la fenêtre. */
  .backdrop.steady {
    place-items: start center;
    padding-top: max(18px, 6vh);
  }

  .panel.steady {
    max-height: calc(100dvh - max(18px, 6vh) - 18px);
    overflow: hidden;
    transition: width 0.2s ease;
  }

  .panel.steady .content {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  @media (prefers-reduced-motion: reduce) {
    .panel.steady {
      transition: none;
    }
  }

  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
    padding: 20px 20px 4px;
  }

  .titles {
    flex: 1;
    min-width: 0;
  }

  h2 {
    padding-top: 6px;
    font-size: 18px;
    font-weight: 800;
    letter-spacing: -0.01em;
  }

  .subtitle {
    margin: 3px 0 0;
    font-size: 12.5px;
    color: var(--muted);
  }

  .head .icon-btn {
    margin: -2px -8px 0 0;
  }

  .content {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px 20px;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: var(--space-2);
    padding: 6px 20px 20px;
  }

  @keyframes fade {
    from {
      opacity: 0;
    }
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(10px) scale(0.98);
    }
  }
</style>
