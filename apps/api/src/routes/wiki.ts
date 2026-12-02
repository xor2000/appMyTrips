import {
  findArticleByName,
  findEntityByNames,
  osmWikidataId,
  placePractical,
  parseWikiRef,
  placeFacts,
  type PlaceAbout,
  type WikiArticle,
  type NearbyArticle,
  type WikiGuide,
  type WikidataEntity,
} from '@mytrips/core';
import { Hono } from 'hono';
import type { AuthEnv } from '../auth/session';
import { overpassUrls } from '../poi/providers';
import { WikiClient } from '../wiki/client';
import { fetchOsmTags } from '../wiki/osm';
import { parsePoint } from './shared';

/** Rayon des articles proches affichés (« À voir autour »). */
const NEARBY_RADIUS_M = 1000;
/** Rayon dans lequel un article est rapproché d'un lieu par son nom. */
const MATCH_RADIUS_M = 300;
const NEARBY_COUNT = 5;

/**
 * Article et entité d'un lieu sans référence, par son nom, dans les articles à moins de 300 m :
 * d'abord les titres français, puis les libellés et alias Wikidata de toutes les langues (nom local
 * « Plaza Nueva » face au titre « Place Neuve (Séville) »). Renvoie aussi les articles proches.
 */
async function findByName(
  wiki: WikiClient,
  point: { lat: number; lng: number },
  name: string,
): Promise<{
  around: NearbyArticle[];
  article: WikiArticle | null;
  entity: WikidataEntity | null;
}> {
  const around = await wiki.nearby('fr', point, NEARBY_RADIUS_M);
  const close = around.filter((a) => a.distanceM <= MATCH_RADIUS_M);
  const title = findArticleByName(close, name);
  if (title) {
    const article = { lang: 'fr', title };
    return { around, article, entity: await wiki.entity(article) };
  }
  const titles = close.map((a) => a.title);
  // Complément : son échec ne fait pas échouer la fiche.
  const names = await wiki.namesOf(titles).catch(() => null);
  const found = findEntityByNames(names, titles, name);
  if (!found) return { around, article: null, entity: null };
  return {
    around,
    article: { lang: 'fr', title: found.title },
    entity: await wiki.entity({ wikidata: found.id }),
  };
}

/** Informations Wikipédia et Wikidata sur un lieu (« À propos »). */
export function wikiRoutes(fetchImpl: typeof fetch) {
  const routes = new Hono<AuthEnv>();

  /**
   * `ref` (« Q123 » ou « langue:titre »), sinon `name` et `lat`/`lng` : article retrouvé par son nom
   * à moins de 300 m ; `osm` (« N123 ») : tags OpenStreetMap utiles à la visite. Renvoie le
   * résumé, les faits, les articles à moins d'un kilomètre, la description, le site officiel, les
   * images Commons de l'entité, les informations pratiques et le guide Wikivoyage. Commons et
   * Overpass sont des compléments : leur échec ne fait pas échouer la réponse.
   */
  routes.get('/about', async (c) => {
    const point = parsePoint(c.req.query('lat'), c.req.query('lng'));
    if (point === null) return c.json({ error: 'invalid_coordinates' }, 400);
    const rawRef = c.req.query('ref');
    const ref = rawRef ? parseWikiRef(rawRef) : null;
    const name = c.req.query('name')?.trim();
    if (rawRef ? !ref : !(name && point)) return c.json({ error: 'invalid_ref' }, 400);
    const osm = c.req.query('osm');
    if (osm !== undefined && !/^[NWR]\d{1,15}$/.test(osm)) {
      return c.json({ error: 'invalid_osm' }, 400);
    }

    const wiki = new WikiClient(fetchImpl, c.env);
    // Tags OSM lus pendant la recherche Wikimedia (indépendants, jamais en échec).
    const tags = osm ? fetchOsmTags(osm, overpassUrls(c.env), fetchImpl) : Promise.resolve(null);
    try {
      let entity: WikidataEntity | null = null;
      let article: WikiArticle | null = null;
      let around: NearbyArticle[] = [];
      let historyFailed = false;
      if (ref) {
        // Entité d'abord : son point (sinon celui fourni) centre les articles proches.
        entity = await wiki.entity(ref);
        article = entity?.article ?? ('wikidata' in ref ? null : ref);
        const center = entity?.coords ?? point;
        if ((entity || article) && center) {
          around = await wiki.nearby(article?.lang ?? 'fr', center, NEARBY_RADIUS_M);
        }
      }
      // Sans référence, ou référence qui ne donne rien (entité supprimée, identifiant erroné) :
      // recherche par le nom et la position, quand ils sont fournis.
      if (!entity && !article && name && point) {
        // Deux pistes menées en parallèle : l'entité du tag `wikidata` de l'élément OSM (la plus
        // sûre, mais Overpass peut être lent) et le rapprochement par le nom dans les articles
        // proches. L'entité OSM l'emporte quand elle existe.
        const [osmEntity, byName] = await Promise.all([
          tags.then((t) => {
            const id = osmWikidataId(t);
            // Même identifiant que la référence déjà introuvable : inutile de le relire.
            const known = ref && 'wikidata' in ref ? ref.wikidata : null;
            return id && id !== known ? wiki.entity({ wikidata: id }) : null;
          }),
          findByName(wiki, point, name),
        ]);
        around = byName.around;
        if (osmEntity) {
          entity = osmEntity;
          article = osmEntity.article;
        } else {
          entity = byName.entity;
          article = byName.article;
        }
      }
      const [summary, history, named, photos, osmTags] = await Promise.all([
        article ? wiki.summary(article) : null,
        // Complément : son échec ne fait pas échouer la fiche (mais la réponse n'est pas gardée).
        article
          ? wiki.history(article).catch(() => {
              historyFailed = true;
              return null;
            })
          : null,
        entity
          ? wiki.labels([
              ...entity.architectIds,
              ...entity.styleIds,
              ...entity.heritageIds,
              ...entity.locatedInIds,
            ])
          : { labels: {}, guides: {} as Record<string, WikiGuide> },
        entity ? wiki.photos(entity.imageFile, entity.commonsCategory).catch(() => []) : [],
        tags,
      ]);
      const practical = placePractical(osmTags);
      const localGuide = entity?.locatedInIds.map((id) => named.guides[id]).find(Boolean);
      const about: PlaceAbout = {
        wikidata: entity?.id ?? null,
        summary,
        facts: entity ? placeFacts(entity, named.labels) : null,
        nearby: around.filter((a) => a.title !== article?.title).slice(0, NEARBY_COUNT),
        description: entity?.description ?? null,
        website: entity?.website ?? practical?.website ?? null,
        photos,
        practical,
        guide: entity?.wikivoyage ?? localGuide ?? null,
        history,
      };
      // Gardée un jour par le navigateur, sauf une réponse vide (ni entité ni article proche) ou
      // incomplète (texte de l'article en échec) : souvent un service Wikimedia momentanément
      // muet, qui laisserait la fiche vide ou sans histoire 24 h.
      const empty = (!about.wikidata && about.nearby.length === 0) || historyFailed;
      c.header('cache-control', empty ? 'no-store' : 'private, max-age=86400');
      return c.json(about);
    } catch {
      return c.json({ error: 'wiki_unavailable' }, 502);
    }
  });

  return routes;
}
