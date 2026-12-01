<script lang="ts">
  import type { PlaceAbout } from '@mytrips/core';
  import { untrack } from 'svelte';
  import { formatDistance } from '#lib/format.ts';

  /**
   * « À propos » d'un lieu : résumé Wikipédia, classements, faits Wikidata et articles proches,
   * chargés une fois à l'affichage. Les textes externes sont affichés comme du texte, jamais
   * interprétés ; les liens viennent de l'API (http(s) uniquement).
   */
  interface Props {
    /** Nom du lieu (texte de remplacement de la vignette). */
    name: string;
    load: () => Promise<PlaceAbout>;
  }

  let { name, load }: Props = $props();

  let view = $state<{ about: PlaceAbout } | 'loading' | 'error'>('loading');

  // Chargé une seule fois (le parent recrée le composant pour un autre lieu).
  $effect(() => {
    let alive = true;
    untrack(load)
      .then((about) => alive && (view = { about }))
      .catch(() => alive && (view = 'error'));
    return () => {
      alive = false;
    };
  });

  const lower = (s: string) => s.charAt(0).toLocaleLowerCase('fr') + s.slice(1);
  const facts = $derived.by(() => {
    if (typeof view !== 'object' || !view.about.facts) return [];
    const f = view.about.facts;
    const rows: [string, string][] = [];
    if (f.inception) rows.push(['Construction', f.inception]);
    if (f.opened) rows.push(['Ouverture', f.opened]);
    if (f.architects.length > 0) {
      rows.push([f.architects.length > 1 ? 'Architectes' : 'Architecte', f.architects.join(', ')]);
    }
    if (f.styles.length > 0) {
      rows.push(['Style', f.styles.map((s, i) => (i === 0 ? s : lower(s))).join(', ')]);
    }
    return rows;
  });
  const empty = $derived(
    typeof view === 'object' &&
      !view.about.summary &&
      facts.length === 0 &&
      (view.about.facts?.heritage.length ?? 0) === 0 &&
      view.about.nearby.length === 0,
  );
</script>

<div class="about" data-testid="place-about">
  {#if view === 'loading'}
    <p class="muted" role="status">Chargement…</p>
  {:else if view === 'error'}
    <p class="muted">Informations indisponibles pour le moment.</p>
  {:else if empty}
    <p class="muted">Aucune information trouvée sur Wikipédia.</p>
  {:else}
    {@const about = view.about}
    {#if about.facts && about.facts.heritage.length > 0}
      <ul class="badges" aria-label="Classements">
        {#each about.facts.heritage as label, i (i)}
          <li>{label}</li>
        {/each}
      </ul>
    {/if}
    {#if about.summary}
      <div class="summary">
        {#if about.summary.thumbnail}
          <img src={about.summary.thumbnail} alt={name} loading="lazy" />
        {/if}
        <p>{about.summary.extract}</p>
      </div>
    {/if}
    {#if facts.length > 0}
      <dl data-testid="place-facts">
        {#each facts as [term, value] (term)}
          <dt>{term}</dt>
          <dd>{value}</dd>
        {/each}
      </dl>
    {/if}
    {#if about.nearby.length > 0}
      <div class="nearby">
        <h4>À voir autour</h4>
        <ul>
          {#each about.nearby as article, i (i)}
            <li>
              <!-- Lien externe (Wikipédia) : resolve() ne s'applique qu'aux routes de l'appli. -->
              <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
              <a href={article.url} target="_blank" rel="noopener noreferrer">{article.title}</a>
              <span class="dist">{formatDistance(article.distanceM)}</span>
            </li>
          {/each}
        </ul>
      </div>
    {/if}
    <p class="credit">
      {#if about.summary}
        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
        <a href={about.summary.url} target="_blank" rel="noopener noreferrer">Lire sur Wikipédia</a>
      {/if}
      <span>Wikipédia, Wikidata · CC BY-SA</span>
    </p>
  {/if}
</div>

<style>
  .about {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    font-size: 13px;
  }

  .muted {
    margin: 0;
    color: var(--muted);
  }

  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .badges li {
    padding: 1px var(--space-2);
    border-radius: var(--radius-pill);
    background: var(--accent-soft);
    color: var(--accent-strong);
    font: 700 11px var(--font-display);
  }

  .summary {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
  }

  .summary img {
    flex: none;
    width: 88px;
    height: 88px;
    object-fit: cover;
    border-radius: var(--radius-md);
  }

  .summary p {
    margin: 0;
    line-height: 1.45;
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
  }

  .nearby h4 {
    margin: 0 0 2px;
    font-size: 12px;
  }

  .nearby ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .dist {
    margin-left: var(--space-1);
    color: var(--muted);
    font-size: 11px;
  }

  .credit {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-2);
    margin: 0;
    color: var(--muted);
    font-size: 11px;
  }

  a {
    color: var(--accent-strong);
  }
</style>
