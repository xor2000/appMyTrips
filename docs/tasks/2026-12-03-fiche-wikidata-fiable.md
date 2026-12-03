# Fiche « Informations » : retrouver de façon fiable l'entité Wikidata d'un lieu

- Date : 2026-12-03
- Type : correction
- Issue : aucune (demande directe)

## Demande

« Les Setas de Séville » n'affichait ni photos ni informations dans la fiche « Informations »,
alors que Wikipédia et Wikimedia Commons ont tout (article FR « Metropol Parasol », entité
Q3087671, alias espagnol « Setas de Sevilla »). L'utilisateur demande un système qui retrouve de
façon fiable les informations des lieux présents sur Wikipédia et Wikidata.

## Ce qui a été fait

- `packages/core/src/wiki/wiki.ts` :
  - `words` ignore les articles et mots de liaison de 3 lettres ou plus (`STOP_WORDS` : « les »,
    « des », « los », « del », « the », « der »…) ;
  - `sameWord` : un mot de 5 lettres ou plus peut différer d'une lettre (deux à partir de 8),
    par une distance d'édition bornée (`editDistance`) ; utilisé par `sameName` (titres) et
    `nameInLabel` (libellés) ;
  - noms composés (« A - B », « A (B) ») : `nameParts` et `partsMatch`, chaque partie incluse
    dans l'un des noms du lieu, dont une partie d'au moins deux mots ;
  - `findEntityByNames(body, ids, name)` travaille sur des identifiants Wikidata (et non plus
    sur les titres français) ; `parseWikidataGeosearch` lit la géorecherche de Wikidata.
- `apps/api/src/wiki/client.ts` : `nearbyEntities` (`list=geosearch` sur Wikidata, 300 m,
  30 entités), `namesOf(ids)` (`wbgetentities`, `props=labels|aliases`, toutes langues), délai
  de 4 s chacun ; User-Agent avec contact (`contactUserAgent`) ; `getJson` traite une réponse
  MediaWiki `{ error }` comme un échec.
- `apps/api/src/poi/providers.ts` : `contactUserAgent(env)` (déplacé depuis le routage, qui
  l'utilise aussi).
- `apps/api/src/routes/wiki.ts` : `findByName` cherche d'abord dans les titres français proches,
  puis dans les libellés des entités Wikidata proches ; une recherche Wikidata en échec rend la
  réponse `no-store`.
- `apps/web/src/lib/api.ts` : `ABOUT_VERSION` passe à `4` (l'API trouve davantage).
- `e2e/mock-services.mjs`, `e2e/wiki.spec.ts` : géorecherche Wikidata factice, alias
  « Pirámides del Louvre » ; nouveau parcours.
- `docs/specification.md`, `CLAUDE.md` (piège Wikimedia).

## Décisions et pourquoi

- **Géorecherche de Wikidata plutôt que les seuls articles français** : elle donne les entités
  ayant des coordonnées, avec ou sans article français, en une requête rapide (Q3087671 à 18 m
  des Setas). Les libellés de 30 entités pèsent 15 à 27 Ko.
- **Overpass écarté** comme piste par le nom (éléments OSM proches avec un tag `wikidata`) : une
  requête mesurée à 42 s, inutilisable pour une fiche. La piste du tag `wikidata` de l'élément
  `osmRef` est gardée telle quelle.
- **Tolérance limitée** (mots de 5 lettres et plus, une ou deux lettres) : couvre les variantes de
  langue (« Séville » / « Sevilla », « musée » / « museo », « cathédrale » / « catedral ») sans
  rapprocher « Plaza Nueva » de « Place Neuve » (deux lettres sur 5) ni « Lyon » de « Lyan ».
- **Noms composés** : la première version essayait chaque partie seule ; la revue a montré que
  « Hotel Inglaterra (Plaza Nueva) » recevait la fiche de la place. Toutes les parties doivent
  désigner le même lieu.
- **User-Agent avec contact** : la page « Wikimedia APIs/Rate limits » (limites nouvelles en 2026) distingue les requêtes « non identifiées » (10 par minute, par IP) de celles qui ont un
  User-Agent conforme avec contact (200 par minute). Le Worker sortant par des IP partagées, une
  fiche (6 à 11 appels) suffisait à dépasser la limite. C'est la cause la plus probable des
  fiches vides constatées en production (non élucidée le 02/12 pour « Plaza Nueva »).

## Bugs et pièges rencontrés

- Rapprochement par le nom trop strict : « Les Setas de Séville » contient « les » et
  « seville », absents de l'alias « Setas de Sevilla » ; aucun titre français ne ressemble à
  « Metropol Parasol ». L'étape choisie sur la carte n'avait pas d'`osmRef` relié à Wikidata.
- **Erreur MediaWiki en HTTP 200** : pendant les essais, une géorecherche limitée a renvoyé
  `{ error }` avec un statut 200, lue comme « aucune entité » (et la fiche aurait été gardée un
  jour). Désormais un échec. Piège noté dans `CLAUDE.md`.
- Les essais répétés depuis la machine ont fait limiter son IP par Wikimedia (429) avec un
  User-Agent sans contact ; avec celui du projet, les requêtes passaient.
- Premier e2e écrit sur le lieu « Musée du Louvre » : il passait sans la correction, car l'étape
  a un `osmRef` dont le tag `wikidata` donne l'entité. Le parcours utilise un lieu choisi sur la
  carte (sans élément relié), le cas réel.

## Tests et vérifications

- Core (`wiki.test.ts`) : alias espagnol et nom de ville traduit, articles ignorés, « dos » gardé,
  tolérance d'une et deux lettres (acceptée et refusée), noms composés (acceptés, commerce
  refusé, partie d'un mot), ordre des entités, `parseWikidataGeosearch`. Vus en échec avant le
  code.
- API (`test/wiki.test.ts`) : géorecherche Wikidata et libellés des entités proches (paramètres,
  ordre), « Les Setas de Séville », libellés indisponibles (`no-store`), erreur MediaWiki en
  HTTP 200, User-Agent avec `CONTACT_URL`, entité OSM malgré l'échec de la recherche. Vus en
  échec avant le code, sauf deux tests de branches déjà correctes (géorecherche réussie puis
  libellés en 503 ; entité OSM gardée), ajoutés à la revue.
- E2E (`wiki.spec.ts`) : lieu choisi sur la carte, nommé « Les Pyramides du Louvre », retrouvé
  (vu en échec : fiche avec « À voir autour » seulement, le symptôme signalé).
- Vrais services (script jetable) : « Les Setas de Séville » donne Q3087671, article
  « Metropol Parasol », image P18 et catégorie Commons ; « Plaza Nueva » donne Q5518485 ;
  « Hotel Plaza Nueva » et « Boulangerie Paul » ne donnent rien. Rapprochement sans
  correspondance : 1,4 ms à froid, 0,01 ms à chaud (Node).
- `pnpm lint`, `pnpm typecheck`, `pnpm test` (370 + 261 + 584), `pnpm build` : verts. E2E : 115
  réussis avec `--workers=1` (un premier passage en parallèle, machine chargée par les tests
  d'API, avait 6 échecs de délai hors de la zone wiki).

## Revue

Revue indépendante : 0 bloquant, 2 importants, 9 mineurs.

- Corrigés : parties d'un nom composé acceptées seules (important) ; délai de 4 s sur la
  recherche Wikidata ; `catch` limité aux appels réseau ; « dos » retiré des mots vides ;
  nombre de sous-requêtes dans la spécification ; tests ajoutés (deux lettres d'écart, libellés
  en 503, entité OSM malgré l'échec).
- Performance (important) : mesurée (voir ci-dessus), pas de changement nécessaire.
- Acceptés et notés dans les limites : formes masculin / féminin rapprochées (« santa » /
  « santo ») ; lieu nommé par son adresse rapproché de la rue ; règle d'inclusion du titre
  français dans les deux sens (« Parking Indigo - Place Vendôme », antérieure).
- Écarté : e2e jugé insuffisant (le Louvre est aussi un article français proche) ; les services
  factices ne servent plus l'ancienne requête par titres et le cas « entité sans article
  français » est couvert par le test d'API (Q11).

## Reste à faire

- Vérifier en production, après déploiement, la fiche des Setas et de « Plaza Nueva ».
- Suivre la consommation CPU du Worker sur `/api/wiki/about` en centre dense (`wrangler tail`).
