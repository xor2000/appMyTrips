import {
  commonsCategoryTitle,
  commonsFileTitle,
  httpUrlOrNull,
  parseCommonsImages,
  parseGeosearch,
  parseHistorySection,
  parseWikidataEntity,
  parseWikidataGeosearch,
  parseWikidataLabels,
  parseWikivoyageGuides,
  wikipediaArticleUrl,
  type NearbyArticle,
  type PlacePhoto,
  type WikiGuide,
  type WikiArticle,
  type WikidataEntity,
  type WikiSummary,
} from '@mytrips/core';
import type { Bindings } from '../env';
import { contactUserAgent } from '../poi/providers';

const DEFAULT_WIKIPEDIA_URL = 'https://{lang}.wikipedia.org';
const DEFAULT_WIKIDATA_URL = 'https://www.wikidata.org';
const DEFAULT_SPARQL_URL = 'https://query.wikidata.org/sparql';
const DEFAULT_COMMONS_URL = 'https://commons.wikimedia.org';
/** Images Commons d'un lieu, au plus. */
const MAX_PHOTOS = 12;
/** Largeur des vignettes demandées à Commons (px). */
const THUMB_WIDTH = 480;
/** Délai de Commons : un complément, qui ne doit pas retarder la fiche. */
const COMMONS_TIMEOUT_MS = 5000;
/** Délai du texte de l'article (section « Histoire ») : un complément. */
const HISTORY_TIMEOUT_MS = 3000;
/** Délai de la recherche des entités proches et de leurs libellés : un complément. */
const SEARCH_TIMEOUT_MS = 4000;
/** Délai d'une requête SPARQL (le service coupe lui-même à 60 s). */
const SPARQL_TIMEOUT_MS = 25_000;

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
  private readonly commons: string;
  /** En-têtes de chaque appel : User-Agent avec contact (palier « identifié » de Wikimedia). */
  private readonly headers: Record<string, string>;

  constructor(
    private readonly fetchImpl: typeof fetch,
    env: Pick<
      Bindings,
      'WIKIPEDIA_URL' | 'WIKIDATA_URL' | 'WIKIDATA_SPARQL_URL' | 'COMMONS_URL' | 'CONTACT_URL'
    >,
  ) {
    this.headers = { 'user-agent': contactUserAgent(env), accept: 'application/json' };
    this.commons = (env.COMMONS_URL ?? DEFAULT_COMMONS_URL).replace(/\/+$/, '');
    this.wikipedia = (env.WIKIPEDIA_URL ?? DEFAULT_WIKIPEDIA_URL).replace(/\/+$/, '');
    this.wikidata = (env.WIKIDATA_URL ?? DEFAULT_WIKIDATA_URL).replace(/\/+$/, '');
    this.sparqlUrl = (env.WIKIDATA_SPARQL_URL ?? DEFAULT_SPARQL_URL).replace(/\/+$/, '');
  }

  /** Requête SPARQL (réponse JSON brute) ; erreur si le service échoue ou dépasse le délai. */
  async sparql(query: string): Promise<unknown> {
    const params = new URLSearchParams({ query, format: 'json' }).toString();
    const res = await this.fetchImpl(`${this.sparqlUrl}?${params}`, {
      headers: { ...this.headers, accept: 'application/sparql-results+json' },
      signal: AbortSignal.timeout(SPARQL_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`SPARQL ${res.status}`);
    return res.json();
  }

  private wikipediaBase(lang: string) {
    return this.wikipedia.replace('{lang}', lang);
  }

  private async getJson(url: string, timeoutMs?: number): Promise<unknown> {
    const res = await this.fetchImpl(url, {
      headers: this.headers,
      ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    });
    if (!res.ok) throw new Error(`Wikimedia ${res.status}`);
    const body: unknown = await res.json();
    // MediaWiki répond à ses erreurs (dont la limite de débit) en HTTP 200, avec une clé `error` :
    // lue comme une réponse vide, elle donnerait une fiche sans entité, gardée un jour.
    if (typeof body === 'object' && body !== null && 'error' in body) {
      throw new Error('Wikimedia : erreur de l’API');
    }
    return body;
  }

  private wikidataApi(params: Record<string, string>, timeoutMs?: number) {
    const query = new URLSearchParams({ ...params, format: 'json' }).toString();
    return this.getJson(`${this.wikidata}/w/api.php?${query}`, timeoutMs);
  }

  /** Entité Wikidata par identifiant, ou par article (`langue:titre`). */
  async entity(ref: { wikidata: string } | WikiArticle): Promise<WikidataEntity | null> {
    const target: Record<string, string> =
      'wikidata' in ref ? { ids: ref.wikidata } : { sites: `${ref.lang}wiki`, titles: ref.title };
    return parseWikidataEntity(
      await this.wikidataApi({
        action: 'wbgetentities',
        ...target,
        props: 'sitelinks|claims|descriptions',
        sitefilter: 'frwiki|enwiki|frwikivoyage|enwikivoyage',
        languages: 'fr|en',
      }),
    );
  }

  /**
   * Entités Wikidata ayant des coordonnées autour d'un point (`list=geosearch` de Wikidata), de la
   * plus proche à la plus lointaine : indépendant des articles, donc aussi les entités sans article
   * français.
   */
  async nearbyEntities(
    point: { lat: number; lng: number },
    radiusM: number,
    limit: number,
  ): Promise<string[]> {
    return parseWikidataGeosearch(
      await this.wikidataApi(
        {
          action: 'query',
          list: 'geosearch',
          gscoord: `${point.lat}|${point.lng}`,
          gsradius: String(radiusM),
          gslimit: String(limit),
        },
        SEARCH_TIMEOUT_MS,
      ),
    );
  }

  /**
   * Libellés et alias, dans toutes les langues, d'au plus 50 entités : réponse brute de
   * `wbgetentities`, lue par `findEntityByNames`.
   */
  async namesOf(ids: string[]): Promise<unknown> {
    if (ids.length === 0) return null;
    return this.wikidataApi(
      {
        action: 'wbgetentities',
        ids: ids.slice(0, 50).join('|'),
        props: 'labels|aliases',
      },
      SEARCH_TIMEOUT_MS,
    );
  }

  /** Libellés (français, sinon anglais) et guides Wikivoyage d'au plus 50 entités, en un appel. */
  async labels(
    ids: string[],
  ): Promise<{ labels: Record<string, string>; guides: Record<string, WikiGuide> }> {
    const unique = [...new Set(ids)].slice(0, 50);
    if (unique.length === 0) return { labels: {}, guides: {} };
    const body = await this.wikidataApi({
      action: 'wbgetentities',
      ids: unique.join('|'),
      props: 'labels|sitelinks',
      languages: 'fr|en',
      sitefilter: 'frwikivoyage|enwikivoyage',
    });
    return { labels: parseWikidataLabels(body), guides: parseWikivoyageGuides(body) };
  }

  private async commonsQuery(params: Record<string, string>): Promise<PlacePhoto[]> {
    const query = new URLSearchParams({
      action: 'query',
      format: 'json',
      prop: 'imageinfo',
      iiprop: 'url|mime|size|extmetadata',
      iiurlwidth: String(THUMB_WIDTH),
      iiextmetadatafilter: 'Artist|LicenseShortName',
      ...params,
    }).toString();
    return parseCommonsImages(
      await this.getJson(`${this.commons}/w/api.php?${query}`, COMMONS_TIMEOUT_MS),
    );
  }

  /**
   * Images Commons du lieu : son image principale (P18) d'abord, puis celles de sa catégorie
   * (P373), sans doublon. Jamais une recherche par mots-clés ou par position.
   */
  async photos(imageFile: string | null, category: string | null): Promise<PlacePhoto[]> {
    const file = imageFile ? commonsFileTitle(imageFile) : null;
    const cat = category ? commonsCategoryTitle(category) : null;
    const [main, members] = await Promise.all([
      file ? this.commonsQuery({ titles: file }) : [],
      cat
        ? this.commonsQuery({
            generator: 'categorymembers',
            gcmtitle: cat,
            gcmtype: 'file',
            gcmlimit: String(MAX_PHOTOS),
          })
        : [],
    ]);
    const seen = new Set(main.map((p) => p.title));
    return [...main, ...members.filter((p) => !seen.has(p.title))].slice(0, MAX_PHOTOS);
  }

  /** Résumé de l'article (API REST) ; null si l'article n'existe pas. */
  async summary(article: WikiArticle): Promise<WikiSummary | null> {
    const path = encodeURIComponent(article.title.replace(/ /g, '_'));
    const res = await this.fetchImpl(
      `${this.wikipediaBase(article.lang)}/api/rest_v1/page/summary/${path}`,
      { headers: this.headers },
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

  /**
   * Section « Histoire » de l'article (texte brut, abrégé), ou null. Un seul appel : texte complet
   * de l'article (`prop=extracts`), dont la section est extraite par `parseHistorySection`.
   */
  async history(article: WikiArticle): Promise<string | null> {
    const query = new URLSearchParams({
      action: 'query',
      prop: 'extracts',
      explaintext: '1',
      exsectionformat: 'wiki',
      redirects: '1',
      titles: article.title,
      format: 'json',
    }).toString();
    return parseHistorySection(
      await this.getJson(
        `${this.wikipediaBase(article.lang)}/w/api.php?${query}`,
        HISTORY_TIMEOUT_MS,
      ),
    );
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
