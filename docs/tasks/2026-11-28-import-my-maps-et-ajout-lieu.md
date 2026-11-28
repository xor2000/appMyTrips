# Import Google My Maps dans les idées, idées en lignes fines, curseur des lieux, « Ajouter un lieu » simplifié

- Date : 2026-11-28
- Type : fonctionnalité
- Issue : aucune

## Demande

- Dans « Liste et carte » et « Plein écran », le curseur au survol d'un lieu doit être celui des trajets.
- Idées : à côté de l'icône « Nouveau dossier », un bouton icône pour importer des points depuis Google My Maps (exemple : export CSV « Bruxelles - Parcours BD » fourni par l'utilisateur), avec le choix du dossier des idées où les importer.
- Idées : lignes plus fines, inspirées de la liste de My Maps (capture fournie : épingle, nom seul tronqué, lignes serrées).
- Carte, « Ajouter un lieu » : retirer « Rechercher » ; « Sur la carte », renommé « Choisir sur la carte », lance directement le choix sur la carte.

## Ce qui a été fait

- `packages/core/src/import/mymaps.ts` (nouveau) : `parseMyMapsCsv` (RFC 4180, séparateur `,` ou `;`, BOM, WKT `POINT`/`POINT Z`, ou colonnes latitude / longitude, colonnes supplémentaires en notes), `parseMyMapsKml` (repères ponctuels à toute profondeur, description CDATA, `ExtendedData`), `parseMyMapsFile` (extension ou contenu ; KMZ refusé avec la marche à suivre), `descriptionToText`, `MyMapsImportError` (messages français), schéma `IdeasImport`, `MYMAPS_IMPORT_MAX` (500).
- `apps/api/src/routes/steps.ts` : `POST /api/trips/:id/steps/import` (`access('write')`, `bodyLimit` 4 Mo, parent validé par `parentIsValid`, nouveau dossier créé dans le même `db.batch`, lieux insérés par `json_each` en lots de 1 Mo). `routes/shared.ts` : `jsonChunks`.
- `apps/web` : `ImportMyMapsDialog.svelte` (nouveau), bouton dans `IdeasPanel.svelte`, `importIdeas` dans `lib/api.ts`, câblage dans la page voyage (`adding.kind === 'import'`, `ideaGroups`, `importMyMaps` par `apply()`).
- `StepCard.svelte` : `cursor: pointer` sur toutes les cartes de lieu ; variante `dense` en lignes fines (sans cadre, icône sans pastille, nom seul, type et durée en `visually-hidden`, infobulle du nom).
- `NewPlaceDialog.svelte` : plus d'onglets ni de recherche ; bouton « Choisir sur la carte » qui lance le choix, puis formulaire de coordonnées. Type `NewPlaceTab` et prop `search` retirés.
- E2E : `e2e/mock-places.mjs` (+ `.d.mts`) partage les lieux factices ; le géocodage inverse factice renvoie le lieu connu aux coordonnées exactes ; `addPlaceViaMap` et `chooseMockPlaceByCoords` passent par les coordonnées. Nouveau `e2e/ideas-import.spec.ts` et sa fixture `e2e/fixtures/mymaps-parcours-bd.csv` (extrait de l'export fourni).
- `docs/specification.md` (§1, §2, §5, §8, §9) et `CLAUDE.md` (helper e2e) mis à jour.

## Décisions et pourquoi

- **Fenêtre « Ajouter un lieu » sans onglets** : sans la recherche, il ne restait qu'une action (choisir sur la carte) et un formulaire (coordonnées). Un bouton radio qui lancerait le choix au changement le déclencherait aussi à la navigation au clavier : bouton réel, puis formulaire visible directement.
- **Formats** : CSV (export d'un calque, format de l'exemple) et KML (export de la carte entière, sans dépendance grâce à `fast-xml-parser` déjà présent). KMZ refusé : il faudrait une bibliothèque de décompression ; My Maps propose de cocher « Exporter au format .KML au lieu de .KMZ ».
- **Catégorie « Autre »** pour tous les lieux importés : le CSV ne porte pas l'icône, et deviner depuis le nom serait peu fiable ; l'utilisateur change la catégorie ensuite.
- **Nouveau dossier par défaut**, nommé d'après le fichier : un import d'un calque forme naturellement un groupe ; « Les idées, sans dossier » et les dossiers d'idées existants restent proposés.
- **Une seule requête d'écriture** (route dédiée) plutôt que 500 `POST /steps` : 500 allers-retours, 500 versions et 500 instantanés, et une liste à moitié importée en cas d'erreur. Insertion par `json_each` : D1 limite à 100 les paramètres liés par requête et à 50 les requêtes par invocation ; lots de 1 Mo car D1 refuse une valeur liée de plus de 2 Mo.
- **Notes importées limitées à 2000 caractères** et corps à 4 Mo : avec 5000 caractères (limite de `StepCreate`), 500 lieux accentués dépassaient les limites raisonnables d'un Worker gratuit.
- **Lignes fines des idées** : nom seul à l'écran (comme My Maps) ; type et durée gardés pour les lecteurs d'écran, ce qui conserve aussi le nom accessible utilisé par les e2e.
- **Curseur** : `pointer` sur toute la carte de lieu (avant : `grab` si déplaçable), comme les tuiles de trajet ; le glisser-déposer reste possible.

## Bugs et pièges rencontrés

- **ReDoS** (relevé par la revue indépendante, confirmé par un test qui bloquait plus de 2 minutes) : `\{\{\s*(\S+?)\s*(?:\|[^}]*)?\}\}?` sur une description `{{|{{|…` sans accolade fermante. Corrigé : description coupée avant les regex, classes exclusives (`[^\s|{}]+`, `<[^<>]*>`).
- **Guillemet au milieu d'un champ non cité** (`Écran 5"`) : il ouvrait une citation et avalait la suite du fichier. Une citation ne s'ouvre plus qu'en début de champ.
- **Échappements Unicode écrits par les outils** : un `﻿` passé par l'outil d'écriture ou par `perl -CSD` a été écrit comme caractère BOM littéral (refusé par ESLint, `no-irregular-whitespace`), et `perl -CSD` a doublement encodé un commentaire. Construire le caractère par `String.fromCharCode(0xfeff)` et relire le fichier après une substitution non ASCII.
- **D1 local et limite de 2 Mo** : le D1 local n'applique pas la limite de taille d'une valeur liée ; le test d'API des notes longues passe même sans découpage. Le découpage est donc testé en unitaire (`jsonChunks`).
- **E2E, clic sur la carte aux coordonnées d'un lieu factice** : depuis que le géocodage inverse factice renvoie le lieu exact, un clic aux coordonnées du Louvre donne « Musée du Louvre ». Le test « Choisir sur la carte » clique à côté et attend aussi que la carte soit immobile (sinon le clic s'est perdu une fois).

## Tests et vérifications

- TDD, tests vus en échec avant le code :
  - `core/src/import/mymaps.test.ts` (19 cas : export réel, images, guillemets, HTML, colonnes supplémentaires, latitude / longitude, géométries ignorées, noms, erreurs, limite, guillemet en milieu de champ, description piégée ; KML, repère seul, XML invalide ; choix du format, KMZ ; schéma `IdeasImport`) ;
  - `apps/api/test/import.test.ts` (12 cas : nouveau dossier, dossier existant, racine, parents refusés, validation, 428/409 sans écriture, 403/404, 500 lieux en une écriture, notes longues, 413, `jsonChunks`) ;
  - web : `ImportMyMapsDialog.test.ts` (7 cas), `IdeasPanel.test.ts` (bouton d'import, lecture seule), `StepCard.test.ts` (variante compacte), `NewPlaceDialog.test.ts` (réécrit, 7 cas).
- E2E : `ideas-import.spec.ts` (3 cas : nouveau dossier et ordre, notes ; dossier existant ; lignes fines et curseur dans les deux affichages), écrits après le code ; `new-place.spec.ts` adapté (plus de recherche, choix lancé aussitôt) ; specs utilisant la recherche de la fenêtre passées aux coordonnées.
- Résultats après la revue : `pnpm lint` et `pnpm typecheck` propres ; unitaires core 263, API 206, web 459 ; `pnpm build` ; e2e complets `--workers=2` (ports 8791 / 8801) : 95 sur 95.
- Non vérifiés : consommation CPU réelle d'un import de 500 lieux en production ; rendu à l'œil des lignes fines sur tablette réelle.

## Revue

- Revue indépendante (sous-agent) : 0 bloquant, 2 importants, 4 mineurs, tous corrigés : valeur liée de plus de 2 Mo (lots `jsonChunks`), corps non borné (`bodyLimit` 4 Mo, notes à 2000 caractères), commentaire mal encodé, ReDoS, guillemet en milieu de champ, fichier énorme lu sans limite (10 Mo).
- Point resté ouvert : CPU d'un gros import non mesuré en production (noté en §9 de la spécification).

## Reste à faire

- Mesurer en production le CPU d'un import de 500 lieux.
- Éventuellement : un dossier par calque pour un KML, catégorie déduite de l'icône KML, KMZ.
