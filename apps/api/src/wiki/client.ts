import {
  httpUrlOrNull,
  parseGeosearch,
  parseWikidataEntity,
  parseWikidataLabels,
  wikipediaArticleUrl,
  type NearbyArticle,
  type WikiArticle,
  type WikidataEntity,
  type WikiSummary,
} from '@mytrips/core';
import type { Bindings } from '../env';
import { USER_AGENT } from '../poi/providers';

const DEFAULT_WIKIPEDIA_URL = 'https://{lang}.wikipedia.org';
const DEFAULT_WIKIDATA_URL = 'https://www.wikidata.org';
const DEFAULT_SPARQL_URL = 'https://query.wikidata.org/sparql';
/** Délai d'une requête SPARQL (le service coupe lui-même à 60 s). */
const SPARQL_TIMEOUT_MS = 25_000;
const HEADERS = { 'user-agent': USER_AGENT, accept: 'application/json' };

/**
 * Accès à Wikipédia et Wikidata depuis le Worker. Les URL de base sont configurables
 * (`WIKIPEDIA_URL`, modèle avec `{lang}`, et `WIKIDATA_URL`) pour un relais ou les services
 * factices des e2e ; les chemins sont ajoutés par concaténation. La langue, déjà validée par
 * `parseWikiRef` (ou fixée à fr/en), devient un sous-domaine.
 */
export class WikiClient {
  private readonly wikipedia: string;
  private readonly wikidata: string;
  private readonly sparqlUrl: string;

  constructor(
    private readonly fetchImpl: typeof fetch,
    env: Pick<Bindings, 'WIKIPEDIA_URL' | 'WIKIDATA_URL' | 'WIKIDATA_SPARQL_URL'>,
  ) {
    this.wikipedia = (env.WIKIPEDIA_URL ?? DEFAULT_WIKIPEDIA_URL).replace(/\/+$/, '');
    this.wikidata = (env.WIKIDATA_URL ?? DEFAULT_WIKIDATA_URL).replace(/\/+$/, '');
    this.sparqlUrl = (env.WIKIDATA_SPARQL_URL ?? DEFAULT_SPARQL_URL).replace(/\/+$/, '');
  }

  /** Requête SPARQL (réponse JSON brute) ; erreur si le service échoue ou dépasse le délai. */
  async sparql(query: string): Promise<unknown> {
    const params = new URLSearchParams({ query, format: 'json' }).toString();
    const res = await this.fetchImpl(`${this.sparqlUrl}?${params}`, {
      headers: { ...HEADERS, accept: 'application/sparql-results+json' },
      signal: AbortSignal.timeout(SPARQL_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`SPARQL ${res.status}`);
    return res.json();
  }

  private wikipediaBase(lang: string) {
    return this.wikipedia.replace('{lang}', lang);
  }

  private async getJson(url: string): Promise<unknown> {
    const res = await this.fetchImpl(url, { headers: HEADERS });
    if (!res.ok) throw new Error(`Wikimedia ${res.status}`);
    return res.json();
  }

  private wikidataApi(params: Record<string, string>) {
    const query = new URLSearchParams({ ...params, format: 'json' }).toString();
    return this.getJson(`${this.wikidata}/w/api.php?${query}`);
  }

  /** Entité Wikidata par identifiant, ou par article (`langue:titre`). */
  async entity(ref: { wikidata: string } | WikiArticle): Promise<WikidataEntity | null> {
    const target: Record<string, string> =
      'wikidata' in ref ? { ids: ref.wikidata } : { sites: `${ref.lang}wiki`, titles: ref.title };
    return parseWikidataEntity(
      await this.wikidataApi({
        action: 'wbgetentities',
        ...target,
        props: 'sitelinks|claims',
        sitefilter: 'frwiki|enwiki',
      }),
    );
  }

  /** Libellés (français, sinon anglais) d'au plus 50 entités. */
  async labels(ids: string[]): Promise<Record<string, string>> {
    const unique = [...new Set(ids)].slice(0, 50);
    if (unique.length === 0) return {};
    return parseWikidataLabels(
      await this.wikidataApi({
        action: 'wbgetentities',
        ids: unique.join('|'),
        props: 'labels',
        languages: 'fr|en',
      }),
    );
  }

  /** Résumé de l'article (API REST) ; null si l'article n'existe pas. */
  async summary(article: WikiArticle): Promise<WikiSummary | null> {
    const path = encodeURIComponent(article.title.replace(/ /g, '_'));
    const res = await this.fetchImpl(
      `${this.wikipediaBase(article.lang)}/api/rest_v1/page/summary/${path}`,
      { headers: HEADERS },
    );
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Wikipédia ${res.status}`);
    const body = (await res.json()) as {
      title?: string;
      extract?: string;
      thumbnail?: { source?: string };
      content_urls?: { desktop?: { page?: string } };
    };
    if (!body.title || !body.extract) return null;
    return {
      title: body.title,
      extract: body.extract,
      thumbnail: httpUrlOrNull(body.thumbnail?.source),
      url:
        httpUrlOrNull(body.content_urls?.desktop?.page) ??
        wikipediaArticleUrl(article.lang, article.title),
    };
  }

  /** Articles autour d'un point (rayon en mètres, 10 000 au plus). */
  async nearby(
    lang: string,
    point: { lat: number; lng: number },
    radiusM: number,
    excludeTitle?: string,
  ): Promise<NearbyArticle[]> {
    const query = new URLSearchParams({
      action: 'query',
      list: 'geosearch',
      gscoord: `${point.lat}|${point.lng}`,
      gsradius: String(radiusM),
      gslimit: '20',
      format: 'json',
    }).toString();
    return parseGeosearch(
      await this.getJson(`${this.wikipediaBase(lang)}/w/api.php?${query}`),
      lang,
      excludeTitle,
    );
  }
}
