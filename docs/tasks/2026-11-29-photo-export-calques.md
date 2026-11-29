# Photo de lieu, fenêtre élargie, My Maps (import et export), nouveaux calques

- Date : 2026-11-29
- Type : fonctionnalité
- Issue : aucune

## Demande

Les points « taille des lieux » et « barre d'outils de la carte » de la demande étaient déjà livrés
(fiche `2026-11-28-taille-lieux-barre-carte.md`). Restent :

1. Photo d'un lieu à la création et à la modification ; fenêtre « Modifier l'étape » élargie avec des
   regroupements (position, infos complémentaires…). Maquettes : artefact Design
   https://claude.ai/artifact/PTsyVpyroEtr1k77pyUoj6 (planches A, B, C).
2. Calques gratuits sans clé intéressants (météo, feux, qualité de l'air…) : proposés dans la planche
   « Calques » de l'artefact.
3. Export d'un jour ou des idées au format Google My Maps.
4. Bouton « Nouveau dossier » du jour déplacé dans l'encart Normal / Compact, sous la barre du temps.

## Choix de l'utilisateur

- Fenêtre : **A · deux colonnes** (photo, nom, adresse, catégories à gauche ; cartes Planning,
  Position, Réservation et infos complémentaires, Notes à droite).
- Photo : **Cloudflare R2** d'abord ; au déploiement, R2 exigeant une carte bancaire même pour son offre gratuite, l'utilisateur a choisi **D1** (table `step_photos`).
- Calques : **tous** ceux proposés : feux (NASA GIBS VIIRS, EFFIS danger d'incendie), Waymarked
  Trails (véloroutes, VTT, pistes de ski), fonds IGN (plan, photos aériennes) et CyclOSM, météo et
  qualité de l'air du lieu (Open-Meteo) et radar de pluie (RainViewer).
- Travail sur la branche courante `claude/map-locations-ui-updates-4fa833`.
- My Maps : **un bouton unique** « Google My Maps » à gauche du bouton dossier dans l'encart du jour,
  et à côté du bouton dossier dans l'en-tête des idées, ouvrant un menu « Importer… » (dans ce jour
  ou dans les idées) et « Exporter… » (fenêtre d'options de la maquette, fichier KML).

## Ce qui a été fait

- **Encart du jour** : `DensitySwitch` accepte des outils (snippet `children`, classe `tool`)
  après un filet : bouton « Google My Maps » puis « Nouveau dossier » (retiré du titre du jour).
- **Google My Maps** : `MyMapsMenu.svelte` (un bouton, menu `ContextMenu` « Importer depuis… » /
  « Exporter vers… », import absent en lecture seule), dans l'encart du jour et l'en-tête des idées
  (`IdeasPanel`, prop `onExport`).
  - Import vers un jour : `IdeasImport.dayId` (core), route `POST /steps/import` (jour du voyage,
    dossier de ce jour), `ImportMyMapsDialog` prop `day`.
  - Export : `core/export/kml.ts` (`toKml`, `kmlColor`, `placeDescription`, caractères interdits
    retirés), `lib/mymaps/export.ts` (`dayKmlDocument`, `ideasKmlDocument`, `kmlFileName`),
    `ExportMyMapsDialog.svelte`, `lib/download.ts`.
- **Photo d'un lieu** : migration `0013_step_photo.sql` (`steps.photo_id`, table `step_photos`),
  `routes/photos.ts` (PUT, DELETE, GET ; lignes supprimées avec l'étape, le dossier et le voyage),
  `Step.photo` ; front : `putStepPhoto`, `deleteStepPhoto`, `stepPhotoUrl`, `lib/photos/resize.ts`,
  branchement dans la page (modification immédiate ; création : envoi juste après le lieu).
- **Fenêtre élargie** : `Modal` prop `wide` (980 px) ; `StepEditor` en deux colonnes (maquette A)
  avec sections « Planning », « Position », « Réservation et infos complémentaires ».
- **Popup du lieu** : photo en tête ; météo du jour et qualité de l'air (`lib/weather/openMeteo.ts`,
  champ `weather` de `MapPopupContent`).
- **Carte** : fonds CyclOSM, Plan IGN, Photos aériennes IGN ; calques (`OVERLAY_IDS`) véloroutes,
  VTT, pistes de ski, feux actifs (GIBS WMS), danger d'incendie (EFFIS WMS), radar (RainViewer) ;
  `BasemapPicker` (cases groupées, liste défilante), `TripMap` (`syncOverlays`, `data-overlays`).
- Documentation : `docs/specification.md` (§1, bindings, §4, §5, §6, §9), `CLAUDE.md` (photos dans D1,
  e2e My Maps).

## Décisions et pourquoi

- Choix de l'utilisateur : fenêtre A, R2 puis D1, tous les calques, branche courante, bouton My Maps unique.
- **Export dans le navigateur** (pas de route d'API) : tout est déjà dans l'instantané du voyage,
  et le Worker n'a que 10 ms de CPU.
- **Export permis en lecture seule** : il ne modifie rien.
- **Feux en WMS** : les tuiles WMTS de GIBS pour VIIRS sont vectorielles (MVT, nom de couche
  inconnu) ; le WMS rend une image directement utilisable. Image de la veille (journée complète).
- **EFFIS `mf010.fwi`** : la couche `ecmwf007.fwi` citée par la documentation n'est plus servie ;
  vérifié par GetMap le 29/11/2026, sans clé.
- **Photo réduite dans le navigateur** (1280 px, WebP sinon JPEG) ; le Worker vérifie type et
  signature (SVG refusé), 1 Mo au plus ; image, identifiant et version dans une seule transaction (jamais d'image orpheline) ; nouvel identifiant à chaque envoi (cache immuable).
- **Photo d'un nouveau lieu** attribuée seulement à l'unique nouvelle étape du même nom et du même
  point (sinon message), pour ne jamais la poser sur l'étape d'un autre membre après un conflit.
- **Météo appelée par le navigateur** (comme les tuiles), mémorisée une heure ; vie privée notée
  dans la spécification.

## Bugs et pièges rencontrés

- Les hooks de réécriture de commandes cassent les heredocs contenant des apostrophes : écrire les
  scripts d'édition dans le scratchpad avec l'outil d'écriture.
- `request()` (api.ts) forçait `content-type: application/json` : un envoi binaire précise
  désormais son propre type.
- E2E : un voyage neuf s'ouvre sur « Tout le voyage » ; sans cliquer l'onglet J1, « Ajouter un
  lieu » range le lieu dans les idées.

## Tests et vérifications

- TDD (tests écrits et vus en échec avant le code, sauf `ImportMyMapsDialog` dont le test a été
  lancé après l'implémentation) : `core/export/kml.test.ts`, `mymaps.test.ts` (dayId),
  `api/test/import.test.ts` (jour), `api/test/photos.test.ts` (7 cas : envoi, remplacement,
  retrait, refus, droits et version, dossier, suppressions), `web` : `mymaps/export.test.ts`,
  `MyMapsMenu`, `ExportMyMapsDialog`, `DensitySwitch`, `IdeasPanel`, `ImportMyMapsDialog`,
  `StepEditor` (deux colonnes, photo), `api.test.ts` (photo), `photos/resize.test.ts`,
  `map/styles.test.ts` (fonds, calques, radar), `BasemapPicker`, `MapPopup`, `map/popups.test.ts`,
  `weather/openMeteo.test.ts`.
- E2E ajoutés : `ideas-import.spec.ts` (import dans un jour, export KML idées et jour numéroté),
  `folders.spec.ts` (dossier dans l'encart), `map-styles.spec.ts` (IGN, feux, danger, radar),
  `photo.spec.ts` (fenêtre élargie, photo servie depuis D1, popup, retrait).
- Suites : `pnpm test` (core 285, api 226, web 533), `pnpm lint`, `pnpm typecheck`, `pnpm build`
  au vert. E2E complet après corrections : 102 passés, 3 en échec (création de voyage hors délai
  dans `context-menu` et `density`, service worker dans `smoke` : charge machine, instabilités
  connues) ; ces trois fichiers et `photo.spec.ts` relancés avec `--workers=1` : 13 passés.
- Vrais services vérifiés à la main (curl) : GIBS WMS, EFFIS WMS, IGN plan et photos, Waymarked
  (cycling, mtb, slopes), CyclOSM, RainViewer, Open-Meteo (prévision et air) : réponses 200.
- Non vérifié : rendu réel dans un navigateur avec les vraies tuiles .

## Revue

- Revue indépendante (11 points, aucun bloquant), tous corrigés : photo d'un nouveau lieu
  attribuée sans ambiguïté ; effacements après écriture sans erreur 500 et objets orphelins (points devenus sans objet
  avec le passage à D1, transactionnel) ; `pruneStaleLegs` inutile
  retiré de l'envoi de photo ; CSP `default-src 'none'; sandbox` sur l'image ; hôte RainViewer
  limité à `https://*.rainviewer.com` ; « aujourd'hui » de la météo pris au fuseau du lieu ;
  caractères interdits retirés du KML ; fenêtre d'import fermée si le jour visé disparaît ;
  commentaire de `wrangler.jsonc` sur R2 corrigé ; vie privée d'Open-Meteo documentée.

## Reste à faire

- Production : migration `0013` (`pnpm --filter @mytrips/api db:migrate:remote`) avant
  `pnpm run deploy`.
