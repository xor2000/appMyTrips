# Fiche « Informations » : lieu nommé dans une autre langue, et page 500 de « Centrer sur la carte »

- Date : 2026-12-02
- Type : correction
- Issue : aucune (demande directe)

## Demande

- Le lieu « Plaza Nueva » (Séville) ne trouvait rien en ligne alors que Wikipédia a l'article
  « Place Neuve (Séville) ». Corriger de deux façons : (1) comparer le nom du lieu aux libellés
  Wikidata de toutes les langues ; (2) prendre l'entité du tag `wikidata` d'OpenStreetMap quand le
  lieu a une référence OSM.
- Corriger la page d'erreur 500 affichée au clic sur « Centrer sur la carte » dans la fiche.

## Ce qui a été fait

- `packages/core/src/wiki/wiki.ts` : `findEntityByNames` (libellés et alias, toutes langues, des
  entités des articles proches, examinés du plus proche au plus loin, même règle de nom que
  `findArticleByName`, extraite dans `sameName`) ; `osmWikidataId` (tag `wikidata` au format
  `Q` + chiffres).
- `apps/api/src/wiki/client.ts` : `namesOf(titles)` (`wbgetentities`, `sites=frwiki`,
  `props=labels|aliases|sitelinks`, sans filtre de langue, 50 titres au plus).
- `apps/api/src/routes/wiki.ts` (`GET /api/wiki/about` sans `ref`) : tags OSM et articles proches
  lus en parallèle ; entité du tag `wikidata` d'abord ; sinon titre français ; sinon libellés
  Wikidata des articles à moins de 300 m. L'échec de la recherche des libellés est toléré.
- `apps/web/src/routes/trips/[id]/+page.svelte` : `centerOnInfo()` lit la cible avant de fermer la
  fiche.
- `e2e/mock-services.mjs` : libellés et alias du Louvre (« Museo del Louvre »).
- `docs/specification.md` (recherche de l'article), `CLAUDE.md` (piège `{@const}`).

## Décisions et pourquoi

- **Même règle de nom pour les libellés** que pour les titres : jamais « le plus proche par
  défaut », un seul mot commun ne suffit pas. Seule la source des noms s'élargit.
- **Libellés seulement si aucun titre ne correspond** : un appel Wikidata de plus, uniquement dans
  ce cas.
- **Tag OSM avant le nom** : c'est l'entité exacte de l'élément cartographié, sans ambiguïté.
- **Articles proches lancés en parallèle d'Overpass** : la lecture des tags (jusqu'à 6 s avec deux
  instances) ne s'ajoute pas à la recherche Wikipédia. Avec une entité OSM, les articles proches
  restent ceux autour du point du lieu.

## Bugs et pièges rencontrés

- Page 500 : dans `{#if info}`, `{@const center = info.center}` est un dérivé en Svelte 5. Le
  gestionnaire faisait `info = null` puis lisait `center`, recalculé sur `null` :
  `TypeError: Cannot read properties of null (reading 'center')`. Aucun autre `{@const}` relu
  après un changement d'état trouvé dans le front. Piège ajouté à `CLAUDE.md`.
- E2E : les tuiles interceptées produisent « Failed to load resource » dans la console ; le test
  de non-régression ignore ce message.
- Suite Vitest du front sous charge : 4 délais de 5 s dépassés ; fichiers verts relancés seuls.

## Tests et vérifications

- Core (`wiki.test.ts`) : nom local dans les libellés espagnols, alias, règle d'un seul mot, ordre
  par distance, réponse inattendue, tag OSM valide ou non. Vus en échec avant le code.
- API (`test/wiki.test.ts`) : libellés des articles à moins de 300 m (titres, `props`, pas de
  filtre de langue), entité du tag OSM sans recherche par le nom, tag absent, libellés
  indisponibles (articles proches renvoyés). Vus en échec avant le code (le dernier en retirant la
  tolérance d'erreur).
- E2E (`wiki.spec.ts`) : « Centrer sur la carte » ferme la fiche sans erreur (vu en échec : page 500) ; lieu renommé « Museo del Louvre » retrouvé par ses libellés (vu en échec avec l'ancienne
  route).
- Suites : voir « Revue ».

## Revue

Revue indépendante (0 bloquant, 4 importants, 4 mineurs), tous corrigés :

- Overpass attendu avant toute la chaîne Wikimedia (latence) : la recherche par le nom
  (`findByName`) et l'entité du tag OSM sont menées en parallèle ; l'entité OSM l'emporte quand
  elle existe.
- Tag `wikidata` OSM périmé : `wbgetentities` renvoie une entité `missing`, que
  `parseWikidataEntity` acceptait (fiche vide, nom jamais essayé) → null, et repli sur le nom
  (tests core et API).
- Faux positifs par libellé local (« Hotel Plaza Nueva » recevait la fiche de la place) : pour
  les libellés et alias, tous les mots du nom du lieu doivent être dans le libellé
  (`nameInLabel`), dans un seul sens (tests).
- CPU du Worker : libellés découpés à la demande, du plus proche au plus loin, arrêt à la première
  correspondance, sans doublon (`Set`).
- Mock d'API qui ne distinguait pas `namesOf` de l'entité par titre ; tests ajoutés pour un tag
  invalide, multiple ou périmé ; attente fixe de l'e2e remplacée par un état observable.

Les tests de ces corrections ont été vus en échec avant elles (sauf l'adaptation du mock et de
l'e2e).

## Reste à faire

- Contrôle contre les vrais services Wikidata et Overpass (Plaza Nueva, Séville).

## Suite du 02/12 : « Plaza Nueva » toujours vide en production

- Constaté après le déploiement : la fiche de « Plaza Nueva » restait vide, sans même « À voir
  autour » ni « Wikidata » dans les sources. Les vraies données conviennent pourtant : article
  « Place Neuve (Séville) » à 54 m, entité Q5518485 de libellé espagnol « Plaza Nueva ».
- Cause la plus probable (la base de production n'a pas pu être lue pour le confirmer) : l'étape a
  une référence Wikidata qui ne donne aucune entité. Le front n'envoyait alors que `ref`, sans
  position : ni article, ni articles proches, ni recherche par le nom.
- Correction : `aboutQuery` (`lib/places/info.ts`) joint le nom et la position à la référence,
  `placeAbout` les envoie ; la route se replie sur la recherche par le nom (tag OSM, titres,
  libellés) quand la référence ne donne ni entité ni article. Les URL changeant, le cache de 24 h
  du navigateur ne ressert pas l'ancienne réponse.
- Tests (vus en échec avant le code) : `api.test.ts` (paramètres envoyés), `info.test.ts`
  (référence avec nom et position), `test/wiki.test.ts` (référence `Q999` introuvable → place
  retrouvée par son nom).
- Revue indépendante (1 important, 3 mineurs) : les lieux d'« Explorer la zone » (`PoiCard`)
  envoyaient encore la référence seule → nom et position joints (test) ; l'entité du tag OSM n'est
  plus relue quand c'est la référence déjà introuvable (test) ; test d'une référence sans position.
  Laissé : une référence « langue:titre » vers une page disparue garde son titre comme article et
  ne se replie pas sur le nom (cas rare : références d'Explorer ; noté dans la spécification).

## Suite du 02/12 : la vraie cause, le cache du navigateur

- Enquête dans Chrome (session de l'utilisateur) : l'étape « Plaza Nueva » n'a **pas** de
  référence Wikidata (`wikidata: null`, `osmRef: N3826639855`) ; l'hypothèse précédente était
  fausse. La requête de la fiche, rejouée sans cache, trouve bien Q5518485 et « Place Neuve
  (Séville) ». Le navigateur, lui, servait pour la même URL une réponse vide de 14:53 GMT,
  gardée 24 h (`private, max-age=86400`) : un lieu sans référence garde la même URL d'une version
  à l'autre.
- Correction : `placeAbout` ajoute `v=2` (`ABOUT_VERSION`) à l'URL, ce qui écarte les réponses
  déjà en cache ; l'API renvoie `no-store` pour une réponse vide (ni entité ni article proche),
  pour qu'un service momentanément muet ne fige pas une fiche vide une journée. Piège noté dans
  `CLAUDE.md`.
- Tests vus en échec avant le code : `api.test.ts` (paramètre `v`), `test/wiki.test.ts`
  (`cache-control` d'une réponse utile et d'une réponse vide).
- Non élucidé : pourquoi la réponse de 14:53 était vide (Wikipédia muet ou limité à ce moment ?).
