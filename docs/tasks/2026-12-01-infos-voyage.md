# Infos de voyage : histoire des lieux, incontournables, horaires vérifiés

- Date : 2026-12-01
- Type : fonctionnalité
- Issue : #71

## Demande

Faciliter la récupération d'informations utiles à l'organisation d'un voyage, avec des services
gratuits et sans compliquer les menus existants (lieu, recherche, explorer) :

- l'histoire des lieux ;
- les incontournables d'une ville, d'une région ou d'un pays ;
- (ajouté pendant la conception) une alerte quand un lieu est fermé au moment prévu.

Une maquette (artefact Design « MyTrips — Infos de voyage ») a été validée d'abord. Les photos
libres (Wikimedia Commons) ont été abandonnées pendant la planification : les photos Commons de
couverture avaient été retirées le 25/11 parce qu'elles étaient souvent hors sujet.

## Ce qui a été fait

- **Horaires d'ouverture** :
  - `packages/core/src/schedule/opening.ts` : `parseOpeningHours` (sous-ensemble courant du
    format OSM), `checkOpening` (« ouvert », « fermé ce jour », « ouvre à », « ferme à »,
    « inconnu ») et `isOpenOnDate` ;
  - `lib/trips/dayViews.ts` : `opening` (alertes par étape, avec le premier autre jour ouvert) ;
  - `StepCard` (pastille et bouton « Déplacer au jour N », par `moveStepTo`), `Timeline` et
    `GroupCard` (transmission), `DaySummary` (compteur), `StepEditor` (alerte en direct sous le
    champ, prop `visit`), `format.ts` (`formatHour`, `openingLabel`).
- **Histoire du lieu (« À propos »)** :
  - `packages/core/src/wiki/wiki.ts` : lecture de l'entité Wikidata, des libellés, du geosearch,
    `placeFacts`, `findArticleByName`, type `PlaceAbout` ;
  - API : `apps/api/src/wiki/client.ts` (`WikiClient` : entité, libellés, résumé, articles
    proches, SPARQL ; URL de base configurables), `routes/wiki.ts` (`GET /api/wiki/about`) ;
    l'ancienne route `/api/poi/wiki` et `poiWiki` sont supprimées ;
  - migration `0014_wiki.sql` (`steps.wikidata`, `top_cache`) ; `wikidata` dans `StepCreate`,
    `Step`, `db/steps.ts` et l'insertion d'une étape ; `poiStepInput` reprend l'entité du tag OSM ;
  - front : `lib/components/wiki/PlaceAbout.svelte`, utilisé par `PoiCard` (détail déplié
    d'« Explorer la zone ») et par `StepEditor` (section repliable « À propos », prop
    `loadAbout`, absente hors ligne) ; `placeAbout` dans `lib/api.ts`.
- **Incontournables** :
  - `packages/core/src/wiki/top.ts` : `topSparql` (requête par portée), `parseTopSparql`,
    `topCacheKey`, types `TopPlace` et `TopResult` ; `Poi.source` accepte `wikidata` ;
  - API : `GET /api/poi/top` (`routes/poi.ts`), cache `db/topCache.ts` (30 jours), noms de la zone
    par `reverseArea` (`routes/geocode.ts`) ;
  - front : `lib/poi/top.ts` (`topPlaceToPoi`, `wikivoyageUrl`), `ExplorePanel` (pastille,
    portée `.seg`, liste numérotée, lien Wikivoyage), page voyage (`topScope`, `searchTop`,
    `shownPois`, `stepOfPoi`, « Déjà ajouté » par l'entité Wikidata), source « Wikidata » dans la
    popup.
- **E2E** : Wikipédia, Wikidata et SPARQL factices (`e2e/mock-services.mjs`), variables passées
  à `wrangler dev` (`playwright.config.ts`) ; `e2e/opening.spec.ts`, `e2e/wiki.spec.ts`.

## Décisions et pourquoi

- **Appels Wikimedia par le Worker** (et non par le navigateur, comme imaginé dans la maquette) :
  cohérent avec l'ancien `/api/poi/wiki` (User-Agent, cache D1, services factices des e2e).
  Ces appels sont des entrées-sorties : la limite de 10 ms de CPU n'est pas en jeu.
- **Notoriété par `wikibase:sitelinks`** dans la requête SPARQL, pas par Pageviews : un appel par
  lieu dépasserait les 50 sous-requêtes du Worker gratuit.
- **Portée par rayons** (ville 10 km, région 80 km) et pays par les lieux classés : requêtes
  rapides et fiables, contrairement aux limites administratives (P131), coûteuses en SPARQL.
- **Parseur maison des horaires** plutôt qu'`opening_hours.js` (dépendance lourde) : tout format
  non compris donne « inconnu », jamais de fausse alerte.
- **Incontournables vus comme des lieux de la découverte** (`topPlaceToPoi`) : popup, menu
  contextuel, pastilles WebGL et ajout réutilisés tels quels ; pas de nouveau menu. Les lignes
  restent sans bouton d'action (décision du 25/11) : l'ajout passe par le menu contextuel, pas
  par les boutons de la maquette.
- **Pas de numéro sur les pastilles de la carte** (la maquette en montrait) : la couche existante
  est réutilisée ; le rang est dans la liste.
- **Entité retrouvée par le nom non enregistrée** sur l'étape : l'enregistrer demanderait une
  écriture (version, droits) à l'ouverture d'une fenêtre ; le `Cache-Control` d'un jour suffit.
- **« Rechercher »** n'a pas de détail déplié : « À propos » n'y est pas ajouté (il faudrait
  ajouter un détail à ses lignes, hors périmètre).

## Bugs et pièges rencontrés

- `pnpm test:e2e -- fichier.spec.ts` lance **toute** la suite (l'argument n'est pas transmis) :
  utiliser `pnpm exec playwright test e2e/fichier.spec.ts`.
- Les tests Vitest du front tombent en délai dépassé (5 s) quand un build e2e tourne en même
  temps : lancer les suites l'une après l'autre.
- Une ligne d'incontournable porte son rang et sa description dans `address` (affichage) :
  `poiStepInput` ne doit pas l'enregistrer comme adresse (corrigé à l'auto-revue, avec un test).
- `wbgetentities` renvoie l'identifiant à la fois en clé et en `id` ; d'anciens tests (et
  certaines réponses) n'ont que la clé : `parseWikidataEntity` accepte les deux.

## Tests et vérifications

- Unitaires (core) : `schedule/opening.test.ts` (33 cas), `wiki/wiki.test.ts`,
  `wiki/top.test.ts`.
- API : `test/wiki.test.ts` (7), `test/poi-top.test.ts` (6), `test/steps.test.ts` (entité
  Wikidata d'une étape) ; tests de `/api/poi/wiki` retirés avec la route.
- Front : `PlaceAbout.test.ts`, `ExplorePanel.test.ts` (incontournables, « À propos »),
  `StepCard.test.ts`, `DaySummary.test.ts`, `StepEditor.test.ts` (alerte d'horaires, « À
  propos »), `dayViews.test.ts`, `explore.test.ts`, `top.test.ts`, `api.test.ts`.
- E2E : `opening.spec.ts` (pastille, compteur, déplacement, « Ouvre à 10 h ») et `wiki.spec.ts`
  (« À propos » dans la découverte et dans la fenêtre, incontournables, portée, ajout, sortie par
  une catégorie).
- Tests vus en échec avant le code pour le core, l'API et les composants ; les e2e ont été écrits
  après l'implémentation (pas vus en échec).
- Suites complètes : `pnpm lint`, `pnpm typecheck`, `pnpm test` (core 344, API 239, web 565),
  `pnpm build` : verts. `pnpm exec playwright test` : 105 verts, 6 en échec dont un vrai
  (`poi.spec.ts` « Tous » attendait toutes les pastilles enfoncées, « Incontournables » compris :
  test adapté) et 5 délais dépassés sous charge ; les 6 relancés avec `--workers=1` : verts.
- Non vérifié : services Wikimedia réels (SPARQL de la portée Pays, pertinence des types) ;
  contrôle visuel manuel dans l'application (couvert par les e2e uniquement).

## Revue

- Auto-revue : l'adresse d'un incontournable ajouté était sa ligne d'info (rang, description) :
  corrigé dans `poiStepInput` (test).
- Revue indépendante (0 bloquant, 5 importants, 10 mineurs), corrigés :
  - cache des incontournables : la portée Pays avait une clé par case de zoom 5 (plusieurs pays
    partageaient la même entrée) et les noms de zone étaient mis en cache. Désormais :
    `country:<nom du pays>`, cases plus fines pour la ville (zoom 13) et la région (zoom 10), et
    les noms demandés à chaque appel (Photon, délai de 5 s) ;
  - SPARQL sans regroupement (plusieurs lignes par lieu sous la limite) : `GROUP BY` avec
    `SAMPLE(?anyType)` et `MAX(?isUnesco)` ;
  - plages d'horaires contiguës (`24/7`, `09:00-12:00,12:00-18:00`) : fausse alerte « Ferme à » ;
    elles sont maintenant fusionnées (tests) ;
  - `/api/wiki/about` faisait deux recherches d'articles proches : une seule désormais (tests) ;
  - entité Wikidata périmée après un renommage ou un déplacement : `wikidata` ajouté au PATCH
    (et à l'annulation), effacé par la fenêtre du lieu (tests) ;
  - mineurs : `lat=` vide accepté par `/api/poi/top` (`parsePoint` commun dans
    `routes/shared.ts`) ; rapprochement par un seul mot (« Café de Flore » → « Flore ») ;
    horaires analysés une fois par étape ; compteurs du bandeau calculés dans `buildDayViews` ;
    `wikidataOf` réutilise `wikiRef` ; rayon en dur remplacé par `--radius-sm`.
- Écartés, avec leur raison :
  - enregistrer l'entité retrouvée par le nom : une écriture (version, droits) à l'ouverture
    d'une fenêtre, pour un gain limité (réponse gardée un jour par le navigateur) ;
  - libellé « Déplacer au jour 2 » au lieu de « J2 » : formulation plus lisible dans une phrase ;
  - délai SPARQL de la portée Région à 80 km : noté dans les limites, à mesurer sur le vrai
    service ;
  - « Église Saint-Pierre » contre « Saint-Pierre » : limite du rapprochement par mots, notée.

## Reste à faire

- Contrôle manuel contre les vrais Wikipédia et Wikidata.
- Migration `0014_wiki.sql` à appliquer en production avant le déploiement.
