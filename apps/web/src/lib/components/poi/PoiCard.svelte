<script lang="ts">
  import { POI_CATEGORY_INFO, wikiRef, type PlaceAbout as About, type Poi } from '@mytrips/core';
  import ResultRow from '#lib/components/places/ResultRow.svelte';
  import PlaceAbout from '#lib/components/wiki/PlaceAbout.svelte';
  import type { AboutQuery } from '#lib/api.ts';
  import type { MenuPoint } from '#lib/steps/contextMenu.ts';

  interface Props {
    poi: Poi;
    selected: boolean;
    added: boolean;
    onSelect: (poi: Poi) => void;
    onContextMenu: (poi: Poi, point: MenuPoint) => void;
    /** « À propos » (Wikipédia, Wikidata), chargé à la première sélection du lieu. */
    loadAbout: (query: AboutQuery) => Promise<About>;
  }

  let { poi, selected, added, onSelect, onContextMenu, loadAbout }: Props = $props();

  /**
   * Article lié par OSM, sinon recherche par le nom autour du lieu. Nom et position joints à la
   * référence : l'API cherche par le nom si l'entité est introuvable.
   */
  const query = $derived.by((): AboutQuery => {
    const ref = wikiRef(poi);
    const at = { name: poi.name, lat: poi.lat, lng: poi.lng };
    return ref ? { ref, ...at } : at;
  });
</script>

<!-- Ligne commune des résultats (sans bouton d'action), dépliée sur le détail du lieu choisi. -->
<ResultRow
  name={poi.name}
  type={poi.stepType}
  meta={`${POI_CATEGORY_INFO[poi.category].label}${poi.address ? ` · ${poi.address}` : ''}`}
  {selected}
  {added}
  expanded={selected}
  data-poi-id={poi.id}
  onSelect={() => onSelect(poi)}
  onContextMenu={(at) => onContextMenu(poi, at)}
>
  {#if selected}
    <div class="detail">
      <PlaceAbout name={poi.name} load={() => loadAbout(query)} />
      <dl>
        {#if poi.openingHours}
          <dt>Horaires</dt>
          <dd class="mono">{poi.openingHours}</dd>
        {/if}
        {#if poi.phone}
          <dt>Téléphone</dt>
          <dd>{poi.phone}</dd>
        {/if}
        {#if poi.website}
          <dt>Site</dt>
          <dd>
            <!-- Lien externe, déjà restreint à http(s) par core (httpUrlOrNull). -->
            <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
            <a href={poi.website} target="_blank" rel="noopener noreferrer">{poi.website}</a>
          </dd>
        {/if}
      </dl>
    </div>
  {/if}
</ResultRow>

<style>
  .detail {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: 0 var(--space-3) var(--space-3);
    font-size: 13px;
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px var(--space-3);
    margin: 0;
  }

  dt {
    color: var(--muted);
    font-weight: 600;
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .mono {
    font-family: var(--font-mono);
    font-size: 12px;
  }

  a {
    color: var(--accent-strong);
  }
</style>
