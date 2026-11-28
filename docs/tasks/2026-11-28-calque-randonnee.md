# Calque des sentiers de randonnée

- Date : 2026-11-28
- Type : fonctionnalité
- Issue : aucune

## Demande

Ajouter aux fonds de carte une couche des randonnées.

## Ce qui a été fait

- `lib/map/styles.ts` : `HIKING_SOURCE` (Waymarked Trails, tuiles transparentes, zoom 18 au plus, attribution), `HIKING_LAYER` (opacité 0,9), `overlayBeforeId` (première couche dont la source appartient à l'appli).
- `BasemapPicker.svelte` : séparateur puis case « Sentiers de randonnée » (`menuitemcheckbox`) sous les fonds ; le menu reste ouvert au clic ; navigation au clavier étendue à la case.
- `TripMap.svelte` : état `hiking`, `syncHiking` (à chaque `style.load` et au changement de la case ; un style pas encore chargé est laissé à `style.load`), `data-hiking`, accès de test `__mapHasLayerForTests`.
- `vite.config.ts` : cache `hiking-tiles` (CacheFirst, 5000 tuiles, 60 jours).

## Décisions et pourquoi

- **Calque plutôt que cinquième fond** : les sentiers servent sur le plan comme sur le topo ou le satellite.
- **Waymarked Trails** : seul service de tuiles de sentiers balisés sans clé, CORS ouvert (`Access-Control-Allow-Origin: *`, vérifié), licence CC-BY-SA avec attribution.
- **Sous les couches de l'appli** : les zones, tracés et lieux restent cliquables et lisibles.
- **Non mémorisé**, comme le choix du fond.

## Bugs et pièges rencontrés

- Un `setStyle` efface sources et couches : le calque est reposé dans le gestionnaire `style.load`, avant les zones (il reste dessous).

## Tests et vérifications

- TDD : `styles.test.ts` (source, couche, `overlayBeforeId` avec et sans couche de l'appli), `BasemapPicker.test.ts` (case cochée ou non, `onHikingChange`, menu laissé ouvert, clavier) vus en échec avant le code.
- E2E `map-styles.spec.ts` (écrit avant le code, lancé seulement après) : « calque des sentiers de randonnée » (tuiles demandées, calque gardé après passage au Topo, retiré).
- Non vérifié : rendu réel des tuiles (interceptées en e2e).

## Revue

Auto-revue seulement : changement court, sans sécurité en jeu.

## Reste à faire

Rien.
