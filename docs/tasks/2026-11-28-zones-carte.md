# Zones sur la carte (polygones à la My Maps)

- Date : 2026-11-28
- Type : fonctionnalité
- Issue : aucune

## Demande

Dans la carte, à côté du bouton « Lieu » (ajouter un lieu), un bouton « Zone » pour tracer une zone (polygone) avec choix de la couleur de remplissage, puis la modifier (titre, description, forme), sur le modèle de Google My Maps (capture fournie : polygone « Eviter », popup avec aire et périmètre, actions couleur, modifier, supprimer).

Choix de l'utilisateur : zone du **voyage entier** ; forme modifiable par **sommets déplaçables** ; **8 couleurs et opacité** ; travail sur la branche courante.

## Ce qui a été fait

- `packages/core/src/zone/zone.ts` (nouveau) : `ZoneCreate`, `ZonePatch` (titre 1 à 200 caractères, description 5000, couleur 0 à 7, opacité 0,1 à 0,8, 3 à 500 sommets `[lng, lat]` dont trois distincts), type `Zone`, `zoneAreaM2` (sphère de 6 378 137 m, formule de Turf), `zonePerimeterM`. `TripSnapshot.zones`.
- API : migration `0012_zones.sql` (table `zones`, points en JSON) ; `src/db/zones.ts` (`getZones`, dans `getSnapshot`) ; `src/routes/zones.ts` (`POST /:id/zones`, `PATCH` et `DELETE /:id/zones/:zoneId`, `access('write')`, `writeWithVersion`, 404 pour une zone d'un autre voyage) ; suppression du voyage étendue aux zones.
- Web :
  - `lib/map/zones.ts` (nouveau) : données GeoJSON des zones et du brouillon, couches MapLibre, opérations sur les sommets (ajout avec dédoublonnage du double-clic, fermeture sur le premier sommet, points milieux, déplacer, insérer, retirer en gardant trois sommets), type `ZoneTool`.
  - `TripMap.svelte` : bouton « Zone » (icône `pentagon`) après « Lieu » ; props `zones`, `onAddZone`, `zoneTool`, `onZoneToolEnd` ; couches des zones sous les tracés et les lieux ; tracé (clics, ligne qui suit le curseur, premier sommet, double-clic, Entrée, « Terminer », Retour arrière, Échap) ; modification de forme (glisser des sommets et des points milieux, double-clic pour retirer) ; popup de zone au clic (après un lieu du fond OSM France, jamais sur un tracé de trajet) ; accès de test `__mapZonesForTests`, `__mapZoneDraftForTests`.
  - `lib/components/zones/ZoneDialog.svelte` (nouveau) : titre, description, pastilles de couleur, curseur d'opacité avec aperçu.
  - `lib/map/popups.ts` : `zonePopupContent` (catégorie « Zone », aire et périmètre, Modifier, Modifier la forme, Supprimer) ; `MapPopup.svelte` : icône `shape`. `lib/format.ts` : `formatArea`. `lib/api.ts` : `createZone`, `updateZone`, `deleteZone`.
  - Page voyage : outil de zone, fenêtres de création et de modification, confirmation de suppression, zone tracée affichée pendant qu'on la nomme ; outil interrompu si la carte se masque ou si l'édition devient impossible (hors ligne).
- E2E : `e2e/zones.spec.ts` (4 cas) ; `e2e/map-helpers.ts` : `clickCount`, `dragMap`, `touchDragMap`, `waitMapStill`, types des nouveaux accès de test.
- `docs/specification.md` : §1, §2 (pilule d'outils), §4 (migration, table), §5 (routes, snapshot), §8 (décision), §9 (limites).

## Décisions et pourquoi

- **Sans bibliothèque de dessin** : deux gestes (tracer, glisser des sommets) se font avec une source GeoJSON et les événements de MapLibre ; `maplibre-gl-draw` ou Terra Draw auraient alourdi le bundle.
- **Points en JSON dans une colonne** : une zone se lit et s'écrit toujours entière ; 500 sommets au plus (environ 20 Ko).
- **Couleur dans la palette des trajets** (variables `--leg-*` du thème, comme les dossiers) plutôt qu'une couleur libre : pas de couleur en dur, cohérence avec le thème.
- **Popup au point cliqué**, comme My Maps. Un lieu du fond « Plan OSM France » passe avant la zone qui le contient (sinon une grande zone rendrait ses lieux inaccessibles) ; un tracé de trajet aussi (il a sa popup).
- **Forme enregistrée dès « Enregistrer la forme »** (pas de fenêtre) ; titre et couleur par « Modifier ».
- **Hors annulation** : comme les créations et suppressions, et pour ne pas étendre la pile d'historique (lots d'étapes et de jours) à un nouveau type d'objet.

## Bugs et pièges rencontrés

- **Proxys Svelte et worker MapLibre** : les points d'une zone viennent du snapshot (`$state`, proxys) ; `setData` les transmet au worker par clonage structuré. Les données GeoJSON copient chaque sommet (`copy` dans `lib/map/zones.ts`).
- **`GeoJSON` non typé dans `apps/web`** : l'espace de noms global n'est pas disponible ; types locaux `ZoneFeatureCollection`.
- **Glisser un sommet pendant le chargement des tuiles** : passer par `whenStyleReady` reporterait le dessin à l'événement `idle` ; `renderDraft` écrit directement dans la source existante.
- **Effet de fermeture des popups sans dépendance** : `popupRef` n'est pas réactif ; sans popup au premier passage, l'effet ne lisait ni `lines` ni `pois` et ne se relançait jamais (même cause que le piège de l'issue #46). Ils sont lus en tête, avec `zones`.
- **`<output>` dans un `<label>`** : élément associable lui aussi, il serait devenu la cible du libellé à la place du curseur d'opacité.
- **E2E** : « Annuler » est aussi le nom du bouton d'annulation de l'en-tête (Ctrl+Z) ; viser celui du bandeau.

## Tests et vérifications

- TDD : tests unitaires et d'API écrits d'abord et vus en échec (module absent, routes 404, table absente) :
  - `core/src/zone/zone.test.ts` (10 cas : défauts, titre, sommets distincts, limite, bornes, couleur, opacité, description, patch, aire, périmètre) ;
  - `apps/api/test/zones.test.ts` (9 cas : snapshot vide, création, modifications, suppression, 400 sans écriture, 428/409, lecteur 403 et inconnu 404, zone d'un autre voyage, suppression du voyage) ;
  - web : `lib/map/zones.test.ts` (10 cas), `ZoneDialog.test.ts` (4), `popups.test.ts` (2), `format.test.ts` (`formatArea`).
- E2E `zones.spec.ts` écrit avant le code mais lancé seulement après : bouton à côté de « Lieu » et Échap ; tracé, fenêtre, popup et rechargement ; modification du titre et de la couleur, point milieu glissé (5 sommets) enregistré et relu, suppression.
- Après la revue : `apps/api/test/zones.test.ts` passe à 11 cas (plafond de 100 zones, corps de plus de 64 Ko, lecteur et inconnu refusés sur PATCH et DELETE), vus en échec avant la correction ; e2e « tablette : un sommet se glisse au doigt sans déplacer la carte » (`touchDragMap`, événements tactiles de Chromium par CDP), écrit avec la correction (pas vu en échec avant).
- Résultats finaux : `pnpm lint` et `pnpm typecheck` propres ; unitaires core 274, API 217, web 476 ; `pnpm build` (par les e2e) ; e2e complets `--workers=2` (ports 8791 / 8801) : 99 sur 99.
- Captures envoyées à l'utilisateur (zone et popup, modification de forme, fenêtre), sur le fond vide des e2e : OpenFreeMap refuse les requêtes de tuiles relayées par Playwright (403), et l'en-tête `CF-Connecting-IP` ajouté par les e2e fait échouer le contrôle CORS du style.
- Non vérifiés : glisser au doigt sur une vraie tablette ; rendu sur les vrais fonds de carte.

## Revue

Revue indépendante (sous-agent) : 0 bloquant, 4 importants, 10 mineurs.

- Corrigés :
  - nombre de zones illimité (important) : 100 par voyage, `400 too_many_zones` et message français ;
  - glisser des sommets impossible au doigt (important) : `touchstart` / `touchmove` / `touchend` (un seul doigt, `preventDefault` contre le déplacement de la carte) ;
  - deux `setData` par mouvement pendant un glisser (important) : un seul effet redessine la zone en cours (au début et à la fin de l'outil) ; les gestes passent par `scheduleDraft`, une écriture par image (`requestAnimationFrame`, annulée au démontage) ;
  - tracé de zone et choix d'une position actifs en même temps (important) : `pickOnMap` abandonne le tracé ;
  - corps non borné : `bodyLimit` de 64 Ko (`413 too_large`) ; `UPDATE` et `DELETE` restreints aussi par `trip_id` ;
  - Échap déjà traité (`defaultPrevented`) ignoré ; Entrée et Retour arrière seulement si le focus est sur la page ou la carte ;
  - double-clic sur le premier sommet suivi d'un zoom : zoom au double-clic réactivé 400 ms après la fin de l'outil ;
  - forme modifiée : affichée tout de suite jusqu'à la réponse (`pendingShape`), rien n'est écrit si elle n'a pas changé.
- Trouvé en vérifiant : l'aperçu de la zone qu'on nomme (identifiant vide) reste dessiné une image après la création ; un clic tombait sur lui (pas de popup). `zoneAt` ignore l'identifiant vide, l'accès de test aussi.
- Laissés ouverts (acceptés) : polygone qui se recoupe accepté ; sur « Plan OSM France » (zoom 15 et plus), la popup d'une zone attend la recherche des lieux du fond ; la forme en cours de modification est dessinée en couleur d'accent, pas dans celle de la zone.

## Reste à faire

- Voir les limites de la spécification (§9, « Zones ») : annulation, préparation hors ligne, import / export, liste des zones.
