# Lieux : info-bulle unique, fiche « Informations », fenêtre du lieu en onglets

- Date : 2026-12-01
- Type : fonctionnalité
- Issue : aucune (demande directe)

## Demande

Évolutions UX des lieux, validées sur une maquette (artefact Design « MyTrips — Lieux :
info-bulle, fiche et onglets ») :

- retirer « À propos » des fenêtres de création et de modification d'un lieu ;
- une seule info-bulle pour tous les lieux de la carte, au-dessus de tout, avec trois actions :
  Modifier, Supprimer, Informations ;
- une nouvelle fiche « Informations » en onglets (Présentation, Histoire, Photos, Infos
  pratiques, Météo), sans données inventées ;
- la fenêtre du lieu en deux onglets (« Le lieu », « Organisation »), avec le même composant
  d'onglets que la fiche.

Retours sur la maquette : en-tête de l'info-bulle refait (icône en tuile à gauche, catégorie et
nom en colonne) ; pas de bouton « Modifier » dans la fiche.

## Ce qui a été fait

- **Core** :
  - `wiki/place.ts` (nouveau) : `parseCommonsImages` (auteur en texte brut par `htmlToText`,
    images et liens http(s) seulement), `commonsFileTitle`, `commonsCategoryTitle`,
    `parseWikivoyageGuides`, `wikivoyageOf`, `osmTagsQuery` (référence `N|W|R` + chiffres),
    `parseOsmTags`, `placePractical` (téléphone, site, `fee`, `charge`, `wheelchair`,
    `reservation`, horaires) ;
  - `wiki/wiki.ts` : l'entité Wikidata donne aussi la description, l'image principale (P18), le
    site officiel (P856), la catégorie Commons (P373), les entités qui la contiennent (P131) et
    son guide Wikivoyage ; `PlaceAbout` gagne `description`, `website`, `photos`, `practical`,
    `guide` ;
  - `schedule/opening.ts` : `openingWeekLines` (horaires lisibles par jour) ; fusion des plages
    mise en commun (`mergeRanges`).
- **API** : `GET /api/wiki/about` accepte `osm` (`400 invalid_osm` sinon) ; client Commons
  (`COMMONS_URL`, image P18 puis 12 images de la catégorie) ; libellés et guides Wikivoyage en un
  appel ; tags OSM par Overpass (`wiki/osm.ts`, instances essayées tour à tour, jamais en échec) ;
  `overpassUrls` partagé avec la découverte.
- **Front** :
  - `components/tabs/Tabs.svelte` et `TabPanel.svelte` : onglets à liseré, clavier (flèches,
    Début, Fin), pastille d'erreur, panneaux toujours montés, fondu discret ;
  - `MapPopup.svelte` / `map/popups.ts` : en-tête en tuile + colonne, actions en tuiles pour les
    lieux (ton : principal, danger, doux), trois actions partout ; hors voyage : « Ajouter… »,
    « Aux idées », « Informations » ; lecture seule : « Informations » ;
  - `components/places/PlaceInfoDialog.svelte` et `places/info.ts` (modèle commun à toutes les
    sources : étape, idée, hébergement, lieu d'Explorer, clic droit, recherche) ;
  - `StepEditor.svelte` : deux onglets, « À propos » retiré, erreur → onglet du champ ;
    création : entité Wikidata reprise ;
  - `weather/openMeteo.ts` : `createForecastLoader` (16 jours, mémorisé une heure) ;
  - page voyage : actions des info-bulles, fiche, suppression d'un hébergement avec
    confirmation, « Ajouter… » prérempli (`fillNewPlace`, entité, horaires et notes d'Explorer) ;
  - `TripMap.svelte` : `.map-popup` en `z-index: 5`.
- **E2E** : services factices Commons, images (`/img/`), tags Overpass par élément, guide
  Wikivoyage ; `showTab` dans `e2e/place-helpers.ts`.

## Décisions et pourquoi

- **Lieu hors voyage : « Ajouter… / Aux idées / Informations »** (choix de l'utilisateur) :
  « Modifier » et « Supprimer » n'ont pas de sens ; « Ajouter… » ouvre la même fenêtre que
  « Modifier », en création.
- **Photos de la catégorie Commons de l'entité** (choix de l'utilisateur) : images propres au
  lieu, jamais une recherche par position (raison du retrait des photos de couverture le 25/11).
- **Fiche sans « Modifier »** (retour sur la maquette) : l'info-bulle l'a déjà.
- **Données en ligne par la route existante `/api/wiki/about`** plutôt qu'une nouvelle route :
  même cache, mêmes services factices ; Commons et Overpass y sont des compléments (échec toléré).
- **Description Wikidata en « Présentation », résumé Wikipédia en « Histoire »** : pas de texte
  affiché deux fois.
- **Pas d'avis** : aucune source gratuite et fiable ; à la place, le guide Wikivoyage du lieu ou
  de l'entité qui le contient.
- **Pas de carte miniature** dans la fiche : « Centrer sur la carte » et un lien OpenStreetMap.
- **« À propos » gardé dans le détail d'« Explorer la zone »** : la demande ne visait que les
  fenêtres du lieu.
- **Panneaux d'onglets toujours montés** (`hidden`) : aucune saisie perdue, validations
  inchangées.

## Bugs et pièges rencontrés

- Les scripts Python lancés sous Windows écrivent en CRLF (mode texte) : relancer Prettier
  (ou `sed -i 's/\r$//'`) sur les fichiers touchés ; un tableau Markdown réaligné par Prettier
  touche tout le tableau : garder les cellules dans la largeur existante.
- Les heredocs Bash contenant une apostrophe typographique (’) étaient coupés par le shell :
  écrire les scripts dans des fichiers.
- En e2e, un champ d'un onglet masqué n'accepte ni `fill` ni `selectOption` : afficher l'onglet
  d'abord (noté dans `CLAUDE.md`).
- Suite Vitest du front sous charge : délais dépassés ; les fichiers relancés seuls passent.

## Tests et vérifications

- Core : `wiki/place.test.ts` (nouveau), `wiki/wiki.test.ts` (champs de l'entité),
  `schedule/opening.test.ts` (`openingWeekLines`).
- API : `test/wiki.test.ts` (photos dans l'ordre sans doublon, tags OSM, guide de la commune,
  site OSM à défaut de Wikidata, Commons/Overpass en erreur, `invalid_osm`, `COMMONS_URL`).
- Front : `Tabs.test.ts`, `PlaceInfoDialog.test.ts`, `places/info.test.ts`, `popups.test.ts`,
  `MapPopup.test.ts`, `StepEditor.test.ts` (onglets, saisies gardées, erreur → onglet,
  création), `openMeteo.test.ts`, `api.test.ts`.
- E2E : `wiki.spec.ts` (fiche depuis une étape, depuis un incontournable, « Ajouter… »),
  `new-place.spec.ts` (hébergement : Informations, Supprimer), `step-popup.spec.ts` (couches,
  clic droit), `poi.spec.ts` ; specs existantes adaptées à l'onglet « Organisation ».
- Tous les tests unitaires et d'API ont été vus en échec avant le code ; les e2e ont été écrits
  avant leur passage, mais lancés après l'implémentation.
- Suites complètes après la revue : `pnpm lint`, `pnpm typecheck`, `pnpm test` (core 363,
  API 244, web 591), `pnpm build` : verts ; `pnpm exec playwright test --workers=2` : 113 verts.
- Non vérifié : vrais services Wikimedia, Commons et Overpass ; contrôle visuel manuel (couvert
  par les e2e et la maquette).

## Revue

- Auto-revue : 8 erreurs de lint (liens externes de la fiche, règle
  `svelte/no-navigation-without-resolve` désactivée en bloc avec sa raison) ; un e2e oublié
  (`photo.spec.ts` cherchait l'encart « Position » dans l'onglet affiché) ; fins de ligne CRLF.
- Revue indépendante (0 bloquant, 2 importants, 9 mineurs), corrigés :
  - photo agrandie : l'original Commons (plusieurs Mo, mis en cache par le service worker) →
    `zoomUrl`, vignette de 1280 px quand l'original est plus large (tests) ;
  - création : l'entité Wikidata d'Explorer était gardée même après un renommage, contrairement
    à la modification → reprise seulement si le nom est inchangé (test) ;
  - délai de 5 s pour Commons et de 3 s par instance Overpass (compléments qui retardaient la
    fiche) ;
  - `osm` envoyé seulement au format `N|W|R` + chiffres (une ancienne valeur libre faisait
    échouer toute la fiche ; test) ;
  - téléphone à plusieurs numéros : appel du premier (test) ;
  - clés `{#each}` par index (données externes) ;
  - jour prévu passé : plus de message « 16 jours à l'avance » (test) ;
  - Échap sur la photo agrandie capté au niveau de la fenêtre, quel que soit le focus (test) ;
  - crédit Commons borné à 200 caractères (test).
- Écartés, avec leur raison :
  - lieu déplacé avant l'ajout : horaires et notes d'Explorer gardés ; ils sont affichés et
    modifiables dans la fenêtre, contrairement à l'entité et à la référence OSM, invisibles ;
  - images Commons limitées à `https://upload.wikimedia.org/` : incompatible avec `COMMONS_URL`
    (relais, services factices des e2e) ; les URL restent limitées à http(s) et affichées en
    `<img>`.
- Les tests des corrections de revue ont été écrits avec les corrections (pas vus en échec
  avant).

## Correctif du 02/12 : page d'erreur 500 sur la fiche

- Constaté en production : « Explorer la zone », « Incontournables », un lieu, puis
  « Informations » affichait la page d'erreur 500 de SvelteKit
  (`Cannot read properties of undefined (reading 'length')`).
- Cause : `GET /api/wiki/about` répond avec `cache-control: private, max-age=86400`. Le
  navigateur a resservi une réponse de la version précédente, déjà demandée par le détail
  d'Explorer, sans `photos` ; la fiche lisait `known?.photos.length`.
- Correction : `placeAbout` (`apps/web/src/lib/api.ts`) complète les champs absents par leurs
  valeurs par défaut (test dans `api.test.ts`, vu en échec avant la correction).

## Reste à faire

- Contrôle manuel contre les vrais Wikipédia, Wikidata, Commons et Overpass.
