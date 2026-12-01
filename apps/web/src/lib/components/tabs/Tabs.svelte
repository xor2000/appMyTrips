<script module lang="ts">
  /** Identifiant de l'onglet `id` (lié à son panneau par `aria-labelledby`). */
  export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`;
  /** Identifiant du panneau de l'onglet `id`. */
  export const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`;

  export interface TabItem {
    id: string;
    label: string;
    /** Pastille rouge : le panneau contient une erreur de saisie. */
    error?: boolean;
  }
</script>

<script lang="ts">
  /**
   * Onglets à liseré inférieur, communs à la fiche « Informations » et à la fenêtre du lieu.
   * Seul l'onglet actif est atteignable par Tab ; flèches, Début et Fin changent d'onglet. Les
   * panneaux sont rendus par le parent (`TabPanel`), tous montés : rien n'est perdu en changeant
   * d'onglet.
   */
  interface Props {
    tabs: TabItem[];
    active: string;
    /** Nom accessible de la liste. */
    label: string;
    idPrefix: string;
    onChange?: (id: string) => void;
  }

  let { tabs, active, label, idPrefix, onChange = () => {} }: Props = $props();

  function select(index: number) {
    const tab = tabs[(index + tabs.length) % tabs.length];
    if (!tab) return;
    onChange(tab.id);
    document.getElementById(tabId(idPrefix, tab.id))?.focus();
  }

  function onKeydown(event: KeyboardEvent) {
    const current = tabs.findIndex((t) => t.id === active);
    const target =
      event.key === 'ArrowRight'
        ? current + 1
        : event.key === 'ArrowLeft'
          ? current - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : null;
    if (target === null) return;
    event.preventDefault();
    select(target);
  }
</script>

<div class="tabs" role="tablist" aria-label={label}>
  {#each tabs as tab (tab.id)}
    <button
      type="button"
      role="tab"
      id={tabId(idPrefix, tab.id)}
      aria-controls={panelId(idPrefix, tab.id)}
      aria-selected={tab.id === active}
      tabindex={tab.id === active ? 0 : -1}
      onclick={() => onChange(tab.id)}
      onkeydown={onKeydown}
    >
      {tab.label}
      {#if tab.error}<span class="dot" role="img" aria-label="contient une erreur"></span>{/if}
    </button>
  {/each}
</div>

<style>
  .tabs {
    display: flex;
    gap: var(--space-5, 20px);
    border-bottom: 1.5px solid var(--line);
    overflow-x: auto;
    scrollbar-width: none;
  }

  button {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 6px;
    margin-bottom: -1.5px;
    padding: 10px 2px 9px;
    border: 0;
    border-bottom: 2.5px solid transparent;
    background: none;
    color: var(--muted);
    font: 700 13.5px var(--font-display);
    cursor: pointer;
    transition:
      color 0.15s ease,
      border-color 0.15s ease;
  }

  button:hover {
    color: var(--fg);
  }

  button[aria-selected='true'] {
    border-bottom-color: var(--accent);
    color: var(--fg);
  }

  button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 2px;
    border-radius: 4px;
  }

  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--bad);
  }
</style>
