<script lang="ts">
  import {
    POI_CATEGORIES,
    POI_CATEGORY_INFO,
    type Poi,
    type PoiCategory,
    type PlaceAbout,
    type TopResult,
    type TopScope,
  } from '@mytrips/core';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import Star from 'lucide-svelte/icons/star';
  import ZoomIn from 'lucide-svelte/icons/zoom-in';
  import ResultGroups from '#lib/components/places/ResultGroups.svelte';
  import SidePanel from '#lib/components/places/SidePanel.svelte';
  import type { AboutQuery } from '#lib/api.ts';
  import { plural } from '#lib/format.ts';
  import { poiResultGroups } from '#lib/places/results.ts';
  import { poiCounts } from '#lib/poi/explore.ts';
  import { wikivoyageUrl } from '#lib/poi/top.ts';
  import type { MenuPoint } from '#lib/steps/contextMenu.ts';
  import PoiCard from './PoiCard.svelte';

  interface Props {
    /** Catégories cochées. */
    categories: PoiCategory[];
    pois: Poi[];
    status: 'idle' | 'loading' | 'ready' | 'error';
    error: string | null;
    zoomTooLow: boolean;
    /** La carte a bougé depuis la dernière recherche. */
    stale: boolean;
    /** Références OSM des étapes du voyage (lieux déjà ajoutés). */
    addedRefs: Set<string>;
    selectedId: string | null;
    onToggleCategory: (category: PoiCategory) => void;
    /** « Tous » : toutes les catégories d'un coup (une seule recherche), ou aucune. */
    onSetCategories: (categories: PoiCategory[]) => void;
    onSearch: () => void;
    onSelect: (poi: Poi) => void;
    /** Clic droit, touche Menu ou Maj+F10 sur un lieu : menu contextuel commun. */
    onContextMenu: (poi: Poi, point: MenuPoint) => void;
    onBack: () => void;
    /** « À propos » d'un lieu (Wikipédia, Wikidata). */
    loadAbout: (query: AboutQuery) => Promise<PlaceAbout>;
    /**
     * Incontournables : portée choisie (null : inactifs) et noms de la zone. Actifs, `pois` porte
     * les incontournables, déjà classés.
     */
    top?: { scope: TopScope | null; area: TopResult['area'] | null };
    /** Choix de la portée (null : désactive) ; absent : pas de pastille « Incontournables ». */
    onTopScope?: (scope: TopScope | null) => void;
  }

  let {
    categories,
    pois,
    status,
    error,
    zoomTooLow,
    stale,
    addedRefs,
    selectedId,
    onToggleCategory,
    onSetCategories,
    onSearch,
    onSelect,
    onContextMenu,
    onBack,
    loadAbout,
    top = { scope: null, area: null },
    onTopScope,
  }: Props = $props();

  const topOn = $derived(top.scope !== null);
  const SCOPES: { scope: TopScope; label: string; area: 'city' | 'region' | 'country' }[] = [
    { scope: 'city', label: 'Ville', area: 'city' },
    { scope: 'region', label: 'Région', area: 'region' },
    { scope: 'country', label: 'Pays', area: 'country' },
  ];

  const counts = $derived(poiCounts(pois));
  const groups = $derived(poiResultGroups(pois));
  const allOn = $derived(!topOn && POI_CATEGORIES.every((c) => categories.includes(c)));
</script>

<SidePanel label="Explorer" title="Explorer la zone" {onBack}>
  <div class="chips" role="group" aria-label="Catégories">
    {#if onTopScope}
      <button
        type="button"
        class="cat top"
        aria-pressed={topOn}
        onclick={() => onTopScope(topOn ? null : 'city')}
        ><Star size={13} aria-hidden="true" />Incontournables
        {#if topOn && status === 'ready'}<span class="count">{pois.length}</span>{/if}</button
      >
    {/if}
    <button
      type="button"
      class="cat"
      aria-pressed={allOn}
      onclick={() => onSetCategories(allOn ? [] : [...POI_CATEGORIES])}>Tous</button
    >
    {#each POI_CATEGORIES as category (category)}
      {@const on = !topOn && categories.includes(category)}
      <button
        type="button"
        class="cat"
        aria-pressed={on}
        onclick={() => onToggleCategory(category)}
      >
        {POI_CATEGORY_INFO[category].label}
        {#if on && counts.get(category) !== undefined}
          <span class="count">{counts.get(category)}</span>
        {/if}
      </button>
    {/each}
  </div>

  {#if topOn}
    <div class="scope">
      <div class="seg" role="radiogroup" aria-label="Portée">
        {#each SCOPES as s (s.scope)}
          <label>
            <input
              class="visually-hidden"
              type="radio"
              name="top-scope"
              value={s.scope}
              checked={top.scope === s.scope}
              onchange={() => onTopScope?.(s.scope)}
            />
            <span>{s.label}</span>
            {#if top.area?.[s.area]}<span class="area">{top.area[s.area]}</span>{/if}
          </label>
        {/each}
      </div>
      <p class="hint small">
        Autour du centre de la carte. Classés par notoriété (articles Wikipédia).
      </p>
      {#if top.area?.city}
        <!-- Lien externe (Wikivoyage) : resolve() ne s'applique qu'aux routes de l'appli. -->
        <!-- eslint-disable svelte/no-navigation-without-resolve -->
        <a
          class="guide"
          href={wikivoyageUrl(top.area.city)}
          target="_blank"
          rel="noopener noreferrer">Guide Wikivoyage de {top.area.city}</a
        >
        <!-- eslint-enable svelte/no-navigation-without-resolve -->
      {/if}
    </div>
    {#if stale}
      <button type="button" class="btn btn-soft refresh" onclick={onSearch}>
        <RefreshCw size={14} />Rechercher dans cette zone
      </button>
    {/if}
  {:else if zoomTooLow}
    <p class="hint"><ZoomIn size={16} />Zoomez pour explorer</p>
  {:else if stale && categories.length > 0}
    <button type="button" class="btn btn-soft refresh" onclick={onSearch}>
      <RefreshCw size={14} />Rechercher dans cette zone
    </button>
  {/if}

  {#if status === 'error' && error}
    <p class="form-error" role="alert">{error}</p>
  {:else if status === 'loading'}
    <p class="hint" role="status">Recherche des lieux…</p>
  {:else if topOn}
    {#if status === 'ready' && pois.length === 0}
      <p class="hint">Aucun incontournable trouvé ici.</p>
    {/if}
  {:else if categories.length === 0}
    <p class="hint">Choisissez une ou plusieurs catégories.</p>
  {:else if status === 'ready' && pois.length === 0 && !zoomTooLow}
    <p class="hint">Aucun lieu trouvé dans cette zone.</p>
  {/if}

  {#if topOn && pois.length > 0}
    <ol class="top-list" aria-label="Incontournables">
      {#each pois as poi (poi.id)}
        <PoiCard
          {poi}
          selected={poi.id === selectedId}
          added={poi.wikidata !== null && addedRefs.has(poi.wikidata)}
          {onSelect}
          {onContextMenu}
          {loadAbout}
        />
      {/each}
    </ol>
    <p class="hint small">Données Wikidata (CC0) et Wikipédia (CC BY-SA).</p>
  {:else if pois.length > 0}
    <p class="total">{plural(pois.length, 'lieu', 'lieux')} dans la zone</p>
    <!-- Groupés par catégorie, comme les résultats de « Rechercher » (composants communs). -->
    <ResultGroups {groups} label="Lieux trouvés" idPrefix="poi-group" key={(poi) => poi.id}>
      {#snippet row(poi)}
        <PoiCard
          {poi}
          selected={poi.id === selectedId}
          added={poi.osmRef !== null && addedRefs.has(poi.osmRef)}
          {onSelect}
          {onContextMenu}
          {loadAbout}
        />
      {/snippet}
    </ResultGroups>
  {/if}
</SidePanel>

<style>
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .cat {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1) var(--space-3);
    border: 1.5px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--fg);
    font: 600 13px var(--font-display);
    cursor: pointer;
  }

  .cat[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent-strong);
  }

  .count {
    min-width: 20px;
    padding: 0 6px;
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--on-accent);
    font-size: 11px;
    line-height: 18px;
    text-align: center;
  }

  .scope {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .area {
    max-width: 100%;
    overflow: hidden;
    font-weight: 500;
    font-size: 10.5px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .guide {
    align-self: flex-start;
    color: var(--accent-strong);
    font-size: 13px;
    font-weight: 600;
  }

  .top-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .hint.small {
    font-size: 12px;
  }

  .hint {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    color: var(--muted);
    font-size: 14px;
  }

  .refresh {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }

  .total {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
</style>
