# Retrait de la PWA, du service worker et du mode hors ligne

- Date : 2026-12-02
- Type : autre (retrait de fonctionnalité)
- Issue : aucune (demande directe)

## Demande

« Enlever tout ce qui est PWA, service worker ou hors ligne : ça ne sera jamais le cas avec ce
site. » Demande faite pendant l'enquête sur la fiche « Informations » de « Plaza Nueva », restée
vide après trois correctifs déployés.

## Contexte : ce que l'enquête dans Chrome a montré

- La correction du cache (`v=2`, PR #80) était bien déployée, mais Chrome tournait encore avec
  l'ancien front : le nouveau service worker était `waiting`, l'ancien servait l'ancienne version
  précachée, et l'invite « Nouvelle version disponible » ne s'affichait pas. Une correction
  déployée n'était donc pas vue par l'utilisateur.

## Ce qui a été fait

- **Retirés** : `@vite-pwa/sveltekit`, `vite-plugin-pwa`, `@vite-pwa/assets-generator` (et le
  script `icons`, `pwa-assets.config.ts`, les icônes `pwa-*` et `maskable-*`), `idb-keyval` ; le
  manifeste (`app.html`) ; `UpdatePrompt`, `InstallPrompt`, `OfflineBanner`, `OfflineDialog` ;
  `lib/offline/` (connexion, copies IndexedDB, chargement avec repli, préchargement des tuiles) ;
  `core/offline/tiles.ts` (`tripBboxes`, `planOfflineTiles`…) ; le bouton « Préparer hors
  ligne » de la carte ; `e2e/offline.spec.ts` et les e2e du manifeste et du service worker.
- `vite.config.ts` : `sveltekit({ adapter, serviceWorker: { register: false } })` à la place de
  `withPwa`.
- **Nettoyage chez les utilisateurs** : `static/sw.js`, service worker « autodestructeur »
  (`skipWaiting`, caches effacés, `clients.claim`, désinscription, onglets rechargés) ; le layout
  efface la base IndexedDB `keyval-store` des anciennes copies.
- Page voyage : chargement direct (`getTrip`), édition selon le seul rôle, Explorer, Rechercher et
  la fiche toujours disponibles. Liste des voyages : `listTrips` direct.
- Échec réseau : `request()` (`lib/api.ts`) transforme la `TypeError` de `fetch` en `NetworkError`
  au message français (« Connexion impossible : le serveur ne répond pas. ») ; une écriture qui
  échoue ainsi donne « Connexion impossible : la modification n'a pas été enregistrée. ».
- Documentation : `docs/specification.md`, `CLAUDE.md` (pièges PWA, IndexedDB, `@vite-pwa`
  retirés ; `sw.js` à garder), `README.md`.

## Décisions et pourquoi

- **`sw.js` autodestructeur plutôt qu'une simple suppression** : un navigateur qui a installé
  l'ancien service worker continuerait sinon de servir l'ancien front précaché, indéfiniment. Le
  navigateur revérifie `/sw.js` à chaque visite : le nouveau fichier prend la place et se retire.
  À garder tant que d'anciens navigateurs peuvent avoir l'ancien service worker.
- **Pas de désinscription depuis la page** : elle ne servirait à rien, l'ancien front servi par
  l'ancien service worker n'a pas ce code.
- **Icônes `favicon` et `apple-touch-icon` gardées** : utiles hors PWA (onglets, favoris).

## Tests et vérifications

- E2E `e2e/no-pwa.spec.ts`, écrit d'abord et vu en échec (service worker inscrit) : ni manifeste
  ni service worker inscrit ; un service worker inscrit à l'adresse `/sw.js` est remplacé par le
  nouveau, qui vide les caches, se désinscrit et recharge l'onglet (rechargement attendu par le
  test ; stable sur trois passages).
- `tripList.test.ts` adapté ; tests unitaires du hors ligne supprimés avec leur code.
- Suites : voir « Revue ».

## Revue

Revue indépendante (0 bloquant, 2 importants, 14 mineurs). Le `sw.js` autodestructeur a été
validé (même adresse et même portée que l'ancien worker Workbox, mise à jour vérifiée sans cache
HTTP, `skipWaiting` passe outre le mode `prompt`, pas de boucle de rechargement).

- Importants, corrigés : un échec réseau au chargement d'un voyage ou de la liste affichait le
  message anglais du navigateur (« Failed to fetch ») → `NetworkError` dans `request()` (test).
- Mineurs corrigés : rejet de `client.navigate` intercepté dans `sw.js` ; test e2e qui vérifie le
  rechargement ; mentions périmées du hors ligne et du service worker dans la spécification et les
  commentaires (`TripMap`, `LegEditor`, `Illustration`, `core/step/schemas.ts`, noms de tests).
- Laissés : `deleteDatabase('keyval-store')` appelé à chaque chargement (coût négligeable, à
  retirer avec `sw.js`) ; le test e2e ne rejoue pas un vrai worker Workbox avec précache (même
  adresse `/sw.js` : le navigateur le remplace de la même façon).

## Reste à faire

- Vérifier dans Chrome, après déploiement, que l'ancien service worker disparaît et que la fiche
  de « Plaza Nueva » s'affiche.
