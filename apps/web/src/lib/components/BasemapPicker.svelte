<script lang="ts">
  import { tick } from 'svelte';
  import Check from 'lucide-svelte/icons/check';
  import Layers from 'lucide-svelte/icons/layers';
  import {
    OVERLAY_GROUPS,
    OVERLAY_LABELS,
    type MapStyleId,
    type OverlayId,
  } from '#lib/map/styles.ts';

  interface Props {
    /** Fond affiché. */
    value: MapStyleId;
    /** Appelé quand l'utilisateur choisit un autre fond. */
    onSelect: (id: MapStyleId) => void;
    /** Calques affichés (choix multiple). */
    overlays: readonly OverlayId[];
    /** Appelé quand l'utilisateur affiche ou masque un calque. */
    onOverlayChange: (id: OverlayId, shown: boolean) => void;
  }

  let { value, onSelect, overlays, onOverlayChange }: Props = $props();
  const uid = $props.id();

  const OPTIONS: { id: MapStyleId; label: string }[] = [
    { id: 'plan', label: 'Plan' },
    { id: 'osmfr', label: 'Plan OSM France' },
    { id: 'cyclosm', label: 'CyclOSM' },
    { id: 'topo', label: 'Topo' },
    { id: 'ign', label: 'Plan IGN (France)' },
    { id: 'ignphoto', label: 'Photos aériennes IGN' },
    { id: 'satellite', label: 'Satellite' },
  ];

  let open = $state(false);
  let root: HTMLElement | undefined = $state();
  let trigger: HTMLButtonElement | undefined = $state();
  let menu: HTMLElement | undefined = $state();

  function items(): HTMLElement[] {
    return menu ? [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')] : [];
  }

  async function show() {
    open = true;
    await tick();
    const list = items();
    (list.find((i) => i.getAttribute('aria-checked') === 'true') ?? list[0])?.focus();
  }

  function close(refocus = false) {
    open = false;
    if (refocus) trigger?.focus();
  }

  function choose(id: MapStyleId) {
    if (id !== value) onSelect(id);
    close(true);
  }

  function onMenuKeydown(event: KeyboardEvent) {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const focusAt = (i: number) => list[(i + list.length) % list.length]?.focus();
    switch (event.key) {
      case 'ArrowDown':
        focusAt(index + 1);
        break;
      case 'ArrowUp':
        focusAt(index - 1);
        break;
      case 'Home':
        focusAt(0);
        break;
      case 'End':
        focusAt(-1);
        break;
      case 'Escape':
        close(true);
        break;
      case 'Tab':
        close();
        return;
      default:
        return;
    }
    event.preventDefault();
  }

  /** Un clic ou un toucher hors du menu le ferme. */
  function onWindowPointerdown(event: PointerEvent) {
    if (open && root && !root.contains(event.target as Node)) close();
  }
</script>

<svelte:window onpointerdown={onWindowPointerdown} />

<!-- Comme la maquette de référence : la liste s'ouvre au-dessus du bouton. -->
<div class="basemap" bind:this={root}>
  {#if open}
    <div
      id="basemap-menu"
      class="menu"
      role="menu"
      aria-label="Choix du fond de carte"
      tabindex="-1"
      bind:this={menu}
      onkeydown={onMenuKeydown}
    >
      <!-- Sections nommées (role="group") : le lecteur d'écran annonce « Fond », « Activités »… -->
      <div class="section" role="group" aria-labelledby="{uid}-fond">
        <span class="group" id="{uid}-fond">Fond</span>
        {#each OPTIONS as option (option.id)}
          <button
            type="button"
            role="menuitemradio"
            aria-checked={value === option.id}
            tabindex="-1"
            onclick={() => choose(option.id)}
          >
            <span>{option.label}</span>
            {#if value === option.id}<Check size={15} aria-hidden="true" />{/if}
          </button>
        {/each}
      </div>
      <!-- Calques groupés par thème : le menu reste ouvert, on peut en cocher plusieurs. Une
           case visible, même vide, distingue ce choix multiple du choix unique du fond. -->
      {#each OVERLAY_GROUPS as group, g (group.label)}
        <div class="sep" role="separator"></div>
        <div class="section" role="group" aria-labelledby="{uid}-g{g}">
          <span class="group" id="{uid}-g{g}">{group.label}</span>
          {#each group.ids as id (id)}
            {@const shown = overlays.includes(id)}
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={shown}
              tabindex="-1"
              onclick={() => onOverlayChange(id, !shown)}
            >
              <span>{OVERLAY_LABELS[id]}</span>
              <span class="box" aria-hidden="true">
                {#if shown}<Check size={12} strokeWidth={3} />{/if}
              </span>
            </button>
          {/each}
        </div>
      {/each}
    </div>
  {/if}
  <button
    type="button"
    class="trigger"
    bind:this={trigger}
    title="Changer le fond de carte"
    aria-haspopup="menu"
    aria-expanded={open}
    aria-controls="basemap-menu"
    onclick={() => (open ? close() : show())}
  >
    <Layers size={16} aria-hidden="true" />
    <span>Fond de carte</span>
  </button>
</div>

<style>
  .basemap {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--space-2);
  }

  .trigger {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    height: 36px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--btn-radius);
    background: var(--surface);
    box-shadow: var(--shadow-float);
    color: var(--fg);
    font: 700 12.5px var(--font-display);
    cursor: pointer;
    transition:
      border-color 0.15s,
      color 0.15s,
      transform 0.05s;
  }

  .trigger:hover,
  .trigger[aria-expanded='true'] {
    border-color: var(--accent);
    color: var(--accent-strong);
  }

  .trigger:active {
    transform: translateY(1px);
  }

  .menu {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 200px;
    /*
     * Fonds et calques nombreux : la liste tient dans la hauteur de la carte (`--basemap-menu-max`,
     * fixée par TripMap) et ne défile que sur une carte basse.
     */
    max-height: var(--basemap-menu-max, min(70vh, 560px));
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--line) transparent;
    padding: 5px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow-window);
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .menu button {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 6px 10px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--fg);
    font: 700 12.5px var(--font-display);
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.12s;
  }

  .menu button:hover {
    background: var(--surface-2);
  }

  /* Fond choisi : teinté. Les calques cochés se lisent à leur case, sans teinte. */
  .menu button[role='menuitemradio'][aria-checked='true'] {
    background: var(--accent-soft);
    color: var(--accent-strong);
  }

  .menu button[role='menuitemradio'][aria-checked='true']:hover {
    background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  }

  /* Focus clavier visible sur toute ligne, cochée ou non. */
  .menu button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: -2px;
  }

  .box {
    display: grid;
    flex: none;
    place-items: center;
    width: 16px;
    height: 16px;
    border: 1.5px solid color-mix(in srgb, var(--muted) 55%, var(--line));
    border-radius: 4px;
    background: var(--surface);
    color: var(--on-accent);
    transition:
      background-color 0.12s,
      border-color 0.12s;
  }

  .menu button:hover .box {
    border-color: var(--muted);
  }

  .menu button[aria-checked='true'] .box {
    border-color: var(--accent);
    background: var(--accent);
  }

  /* La coche apparaît d'un petit saut quand on affiche un calque. */
  .box > :global(svg) {
    animation: tick-pop var(--dur-pop) var(--ease-pop);
  }

  @keyframes tick-pop {
    from {
      transform: scale(0.3);
      opacity: 0;
    }
  }

  .sep {
    flex: none;
    height: 1px;
    margin: 4px 4px 2px;
    background: var(--line);
  }

  .group {
    padding: 4px 10px 2px;
    color: var(--muted);
    font: 800 10px var(--font-display);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
</style>
