# MyTrips — consignes pour Claude

Lire aussi : [docs/specification.md](docs/specification.md) (architecture, décisions, limites) et les
entrées récentes de [docs/tasks/](docs/tasks/). Feuille de route : épique #1 et ses sous-issues (lots).

## Commandes

```bash
pnpm install
pnpm dev            # front Vite (5173) + Worker local (8787)
pnpm test           # Vitest : core, api (runtime Workers, puis Node.js + SQLite), web (jsdom)
pnpm test:e2e       # Playwright : front et API servis par Node.js (port 8788)
pnpm lint           # ESLint + Prettier --check
pnpm typecheck      # tsc + svelte-check
pnpm build          # build de production du front
```

Vérifications attendues avant de rendre un travail : `pnpm lint`, `pnpm typecheck`, `pnpm test`,
`pnpm build`, `pnpm test:e2e`.

## Structure et responsabilités

- `packages/core` : **toute la logique métier pure** (schémas Zod, calculs d'horaires, GPX, catégories…),
  sans dépendance au DOM ni à Cloudflare. Partagée par le front, l'API et la future appli mobile.
  Exportée en source TypeScript (`exports: ./src/index.ts`), sans étape de build.
- `apps/api` : API Hono. Production : serveur Node.js (`src/node/`, SQLite), qui sert aussi le front en HTTPS ; développement et tests : Worker (`src/index.ts`, D1 locale). `src/app.ts` (`createApp({ auth })`) monte les routes sous `/api` ;
  `src/index.ts` exporte `createApp()` avec la session par cookie (`src/auth/`). Routes métier dans `src/routes/`, requêtes D1
  dans `src/db/`. Droits par voyage : middleware `access('read' | 'write' | 'owner')`. Bindings dans
  `src/env.ts`. Migrations D1 dans `migrations/`.
- `apps/web` : SvelteKit 3 en SPA (`ssr = false`, `adapter-static` avec `fallback: 'index.html'`).
  Configuration SvelteKit **dans `vite.config.ts`** (`sveltekit({ … })`), il n'y a pas de `svelte.config.js`.
  Pas de PWA ni de service worker (retirés le 02/12/2026) : `static/sw.js` est un service worker
  « autodestructeur » qui désinscrit l'ancien chez les utilisateurs ; ne pas le supprimer.
- `e2e` : parcours Playwright.

## Conventions

- **Cible : desktop et tablette uniquement.** Pas de travail d'adaptation pour téléphone : une
  application mobile distincte viendra plus tard (réutilisant `packages/core`).
- Interface, messages et commentaires en **français** ; identifiants de code en anglais.
- TypeScript strict (`noUncheckedIndexedAccess`). Svelte 5 avec runes (`$props`, `$state`, `$derived`).
- Tests : `*.test.ts` à côté du code (core, web) ou dans `apps/api/test/`. Noms de tests en français.
  TDD : écrire les tests d'abord et les voir échouer.
- Styles : uniquement via les variables CSS. `apps/web/src/lib/styles/tokens.css` (polices,
  rayons, espacements) et le thème unique « Carnet clair », `styles/themes/carnet.css` sur `:root`
  (couleurs et variables de forme). Pas de couleur en dur dans les composants. Plus de choix de
  thème (Pastel ludique et Automatique retirés le 28/11/2026).
- Dépendances en version exacte (`.npmrc` : `save-exact=true`).
- Pas de secret dans le dépôt : `/srv/mytrips/config/env` sur le serveur, `apps/api/.dev.vars` en local.

## Pièges connus

- **SvelteKit 3** : l'alias `$lib` n'existe plus. Utiliser `#lib/...` (champ `imports` de
  `apps/web/package.json`) **avec l'extension** pour les modules TS : `import { x } from '#lib/api.ts'`.
- **Tests du Worker** : `@cloudflare/vitest-plugin` (l'ancien `@cloudflare/vitest-pool-workers` est
  déprécié). Appeler le Worker avec `exports.default.fetch()` de `cloudflare:workers` (`SELF` est
  déprécié). Le typage passe par `Cloudflare.GlobalProps.mainModule` dans `apps/api/test/env.d.ts`.
  Premier appel lent (démarrage de workerd) : `testTimeout` de 20 s, paquets testés un par un.
- **Authentification maison** (`apps/api/src/auth/`, `routes/auth.ts`) : aucun contournement de
  développement. En local, `.dev.vars` doit définir `AUTH_SECRET` (et `ADMIN_EMAILS`) ; on crée son
  compte sur `/connexion`. Toute écriture `/api` exige un en-tête `Origin` de la même origine (CSRF).
- **Routes publiques** : `/api/health` et les routes de `publicAuthRoutes` (captcha, inscription,
  connexion, déconnexion, réinitialisation) sont montées **avant** `sessionAuth()` dans `app.ts`.
- **Partage** : uniquement par lien d'invitation. `PUT /members/:email` ne fait que changer le rôle d'un
  membre existant ; dans les tests d'API, ajouter un membre avec `addMember()` de `test/helpers.ts`.
- **Front et 401** : `setUnauthorizedHandler` (layout) renvoie un `401 unauthorized` vers
  `/connexion?suite=…`. Une erreur métier ne doit donc jamais répondre 401 (mauvais mot de passe
  actuel : `400 wrong_password`).
- **Tests d'API** : utiliser `call(user, method, path, body?, headers?)` de `apps/api/test/helpers.ts`
  (identité par en-tête `x-test-user`, vraie D1, migrations appliquées par `test/apply-migrations.ts`).
  L'isolation du stockage entre tests n'est pas garantie : ne jamais supposer une base vide (filtrer
  sur ses propres données).
- **Paramètres de chemin Hono** : `c.req.param()` renvoie la valeur **déjà décodée**. Ne pas rappeler
  `decodeURIComponent` (un `%` ferait planter la route).
- **Verrou optimiste** : toute écriture sur un voyage ou ses objets passe par `writeWithVersion`
  (`apps/api/src/routes/trips.ts`) : version incrémentée et requêtes conditionnées dans un seul
  `db.batch`.
- **Marqueurs HTML de MapLibre** : MapLibre les place par un `transform` en ligne. Jamais de
  `transition`, de `transform` ni de `scale` en CSS sur l'élément du marqueur : une transition le
  fait traîner derrière la carte, et `scale` s'applique aussi à la translation (le marqueur
  s'éloigne de son lieu, d'autant plus qu'il est loin du coin de la carte). Le visuel et sa mise
  en évidence (`scale`) vont sur un élément intérieur (`.pin` dans `TripMap.svelte`). Pour des points nombreux, préférer une couche
  WebGL (source GeoJSON, `setFeatureState`), comme les lieux de la découverte (`lib/map/pois.ts`).
- **`{@const}` de Svelte 5 = dérivé** : relu après un changement d'état dans un gestionnaire, il est
  recalculé. Dans `{#if x}{@const v = x.y}`, un clic qui fait `x = null` puis lit `v` lève une
  erreur (page 500, bouton « Centrer sur la carte » de la fiche, 02/12/2026) : lire la valeur avant
  de changer l'état, ou passer par une fonction.
- **Effet Svelte et collection non réactive** : un `$effect` ne dépend que de ce qu'il lit à son
  premier passage. Une prop lue seulement dans une boucle sur une `Map` non réactive (marqueurs de
  `TripMap`), vide au départ, ne crée aucune dépendance : l'effet ne se relance jamais. Lire l'état
  avant la boucle (cas du survol des lieux, issue #46).
- **`map.isStyleLoaded()`** reste faux tant que des tuiles chargent : une mise à jour de source
  ou de couche conditionnée par lui doit être reportée (`whenStyleReady` de `TripMap.svelte`,
  à l'événement `idle`), sinon elle est perdue.
- **MapLibre 6** : son worker doit être déclaré explicitement
  (`import('maplibre-gl/dist/maplibre-gl-worker.mjs?url')` puis `setWorkerUrl`), sinon il est
  cherché à côté du chunk et introuvable dans le build. L'e2e « la carte charge
  son web worker sans erreur » le vérifie.
- **E2E** :
  - base SQLite dédiée (`apps/api/.wrangler/e2e`), **effacée puis migrée à chaque démarrage**
    (accumulée, la liste des voyages finissait par dépasser les délais) ; noms de voyages uniques
    (`uniqueName`), les tests tournant en parallèle sur la même base ;
  - fenêtre de 1280 × 900 : un glisser-déposer ne doit jamais demander de défilement (Playwright
    fait défiler jusqu'à la cible pendant le glisser et Chromium perd alors le dépôt) ;
  - machine chargée (autres serveurs) : délais dépassés en série ; relancer avec `--workers=1` ;
  - ports 8788 / 8798 déjà pris par une autre copie du projet : `reuseExistingServer` lance alors
    les tests contre son serveur (page `{"error":"not_found"}`, setup en échec) ; choisir d'autres
    ports avec `E2E_PORT` et `E2E_MOCK_PORT` ;
  - tuiles de carte interceptées (style vide) ;
  - **ajouter un lieu** : `addPlaceViaMap(page, requête, résultat, { day })` (`e2e/place-helpers.ts`) :
    bouton « Ajouter un lieu » de la carte, fenêtre « Ajouter un lieu » (plus de recherche : coordonnées du
    lieu factice, que le géocodage inverse factice renvoie à l'identique ; lieux dans
    `e2e/mock-places.mjs`), puis « Nouveau lieu » et « Ajouter » (jour affiché par défaut,
    `day: 2` ou `'idées'` sinon). Un clic sur la carte aux coordonnées exactes d'un lieu factice
    renvoie ce lieu, pas « Lieu sur la carte ». Il n'y a plus de bouton
    d'ajout sous les jours ; en « Plein écran », passer en mode Carte ;
  - compte principal `dev@example.test` connecté par le projet `setup` (`e2e/auth.setup.ts`), session
    réutilisée par `storageState` (`e2e/.auth/`, ignoré par git) ;
  - autre utilisateur : `anonymousContext(browser)` puis `signupViaUi` (`e2e/auth-helpers.ts`) ; un
    `browser.newContext()` hérite sinon de la session du projet ;
  - chaque contexte envoie sa propre IP fictive (`CF-Connecting-IP`, crue par le serveur en HTTP local seulement) :
    les bannissements et la limite de 5 inscriptions par IP et par heure ne gênent pas les autres tests ;
  - `getByLabel` fait une recherche partielle insensible à la casse : utiliser `{ exact: true }`
    pour des libellés courts (« Du » correspond aussi à « Nom du voyage »).
    De même pour les boutons : toute fenêtre (`Modal`) a une croix « Fermer la fenêtre », donc
    `getByRole('button', { name: 'Fermer', exact: true })` ;
  - plus de page d'accueil : `page.goto('/')` redirige vers le dernier voyage consulté (ou l'écran
    « Aucun voyage »). On change de voyage par la liste « Choisir un voyage » de l'en-tête
    (combobox personnalisée : la cliquer, puis cliquer l'option de la liste « Voyages » avec
    `getByRole('option', { name, exact: true })` ; les options n'existent que liste ouverte) ; le
    nom du voyage reste un `<h1>` (réservé aux lecteurs d'écran) pour les attentes.
- **Écritures sur un voyage (front)** : toujours passer par `apply()` de la page voyage (file
  `createSerialQueue`) et lire la version au moment de l'exécution (`() => updateStep(id, …, version(), …)`).
  Deux écritures rapprochées avec la même version donnent un faux conflit.
- **Zones de dépôt** (`DropZone.svelte`) : hauteur fixe. Une zone qui grandit pendant un glisser décale
  la liste sous le curseur et le dépôt tombe ailleurs (constaté en e2e).
- **Clés de `{#each}`** : jamais construites à partir de données externes supposées uniques (Photon
  renvoie parfois deux fois le même lieu). Une clé en double lève `each_key_duplicate` et SvelteKit
  affiche sa page d'erreur 500.
- **E2E et services externes** : Photon et Overpass sont appelés par l'API, pas par le
  navigateur (une interception Playwright ne les voit pas). Playwright lance des services factices
  (`e2e/mock-services.mjs`, port 8798) et passe `PHOTON_URL`, `OVERPASS_URLS`, `WIKIPEDIA_URL`
  (modèle avec `{lang}`), `WIKIDATA_URL`, `WIKIDATA_SPARQL_URL` et `COMMONS_URL` au serveur Node.js
  (Wikipédia, Wikidata, SPARQL et Commons aussi appelés par l'API ; images Commons factices
  servies par `/img/`). Pour un seul fichier e2e :
  `pnpm exec playwright test e2e/x.spec.ts` (`pnpm test:e2e -- x.spec.ts` lance toute la suite).
  Après un glisser-déposer, attendre que le résultat soit affiché avant l'action suivante.
- **Ajout d'un trajet (timeline « Liste »)** : sans trajet, la barre « + trajet » est masquée et
  sans `pointer-events` hors survol. En e2e, survoler la tuile (`tile.hover()`) avant de cliquer un
  mode, sinon le clic n'atteint jamais le bouton.
- **Wikimedia (Wikipédia, Wikidata, Commons)** : User-Agent avec contact obligatoire
  (`contactUserAgent` de `poi/providers.ts`, `CONTACT_URL`), sinon palier « non identifié » de
  10 requêtes par minute et par IP : 429 et fiches vides.
  MediaWiki renvoie ses erreurs (limite de débit…) en **HTTP 200** avec une clé `error` :
  `getJson` de `wiki/client.ts` les traite comme un échec, jamais comme une réponse vide.
- **Réponses d'API mises en cache par le navigateur** (`cache-control: max-age`, ex.
  `/api/wiki/about` 24 h) : après un déploiement, le front peut recevoir une réponse de la version
  précédente. Tout champ ajouté à une telle réponse doit recevoir une valeur par défaut côté client
  (`placeAbout` de `lib/api.ts`), sinon page d'erreur 500 (constaté le 02/12/2026). Quand l'API
  change ce qu'elle trouve, incrémenter `ABOUT_VERSION` (paramètre `v`) : sinon le navigateur
  ressert l'ancienne réponse un jour. Une réponse vide (ni entité ni article proche) n'est jamais
  mise en cache (`no-store`).
- **Fenêtres à onglets** (fenêtre du lieu, fiche « Informations » ; `Tabs` et `TabPanel`) : les
  panneaux masqués restent montés. En e2e, `fill`, `check`, `selectOption` et les clics exigent un
  champ visible : afficher d'abord l'onglet (`showTab(dialog, 'Organisation')` de
  `e2e/place-helpers.ts`) ; `toHaveValue` lit aussi un champ masqué. En test unitaire,
  `getByRole` ignore les panneaux masqués (`getByLabelText` non). La fiche « Informations » n'a
  d'onglets que pour un contenu long (au moins trois rubriques dont une longue) : un test sur un lieu
  peu renseigné cherche le texte dans la fenêtre, sans `showTab`.
- **Choix exclusifs des fenêtres** (`.seg`, `.cat-grid`, `.swatches` de `controls.css`) : boutons radio
  masqués (`visually-hidden`) dans leur libellé. En e2e, cliquer le libellé (`getByText('Vélo', { exact:
true })`, `getByTitle('Rose')` pour une pastille) : un clic direct sur le bouton radio masqué est
  intercepté par le libellé. Les lire par `getByRole('radio', { name })`.
- **Échap et fenêtres** : entre deux écouteurs d'un même événement réel, les microtâches s'exécutent.
  Un écouteur qui réaffiche une fenêtre (abandon du choix sur la carte) doit appeler
  `preventDefault()` : `Modal` ignore un Échap déjà traité, sinon il se fermerait aussitôt.
- **Taille d'affichage** (`zoom` CSS sur `<html>`, 80 / 90 / 100 %) : une coordonnée de la carte
  (`__mapProjectForTests`) est en pixels de la carte ; pour cliquer à l'écran, la multiplier par
  `largeur affichée du canevas / offsetWidth` (voir `clickMapAt` de `e2e/map-helpers.ts`).
- **URL de base des services externes** : construire les URL par concaténation
  (`${base}/api/v5/plan`), jamais `new URL('/chemin', base)`, qui efface le chemin de la base (relais,
  services factices des e2e sous `/osrm`, `/transitous`…).
- **Routage en test** : `vitest.config.ts` fixe `OSRM_URL` sur une adresse injoignable : un test qui
  crée un trajet sans fetch factice obtient une estimation, jamais un appel au vrai OSRM. Les tests du
  routage passent `OSRM_URL: undefined` et leur propre fetch (`routeCaller` de `test/legs.test.ts`).
- **Trajets** (`apps/api/src/routes/legs.ts`) : toute écriture qui change l'ordre ou les jours des
  étapes doit finir par `pruneStaleLegs` (fait par `snapshot()` dans `routes/steps.ts` et par le
  PATCH du voyage). Le front n'affiche que les trajets des paires requises (`dayPairs`).
- **Travail lourd côté navigateur** : l'API tourne dans un seul processus Node.js, qu'un long calcul bloque. Un calcul
  coûteux sur des données de l'utilisateur (ex. analyse GPX, `core/gpx`) se fait dans le navigateur
  avec le même code `core`, et l'API n'en valide que le résultat.
- **Découverte de lieux** (`apps/api/src/routes/poi.ts`) : jamais de requête automatique au
  déplacement de la carte (politique d'usage d'Overpass) ; le cache `poi_cache` (case de zoom 13 ×
  catégorie, 7 jours) ne doit recevoir que des réponses complètes. Les tests d'API fixent
  `OVERPASS_URLS` et `GEOAPIFY_API_KEY` (`poiCaller`) et explorent chacun leur propre zone.
- **Routes d'étapes** (`apps/api/src/routes/steps.ts`) : utilitaires communs (`access`, `parseBody`,
  `requireVersion`, `writeWithVersion`) dans `routes/shared.ts`.
- **Ordre des routes Hono** : une route déclarée avant `app.use('*', sessionAuth())` reste publique
  (c'est voulu pour `/api/health`). Toute nouvelle route doit être déclarée **après** le middleware.
- **Déploiement** (`deploy/README.md`) : `pnpm run deploy` (front et API, vers le serveur). `pnpm deploy` sans `run` est une
  commande intégrée de pnpm. Ne jamais déployer depuis une branche d'avant le 08/12/2026 : elle viserait l'ancien Worker, supprimé.
  Les migrations sont appliquées au démarrage du serveur : rien à lancer à la main en production.
- **HTTPS** : sans `TLS_CERT` et `TLS_KEY`, le serveur n'écoute qu'en HTTP sur `127.0.0.1` et croit `CF-Connecting-IP` (e2e).
  Avec, il n'accepte que l'hôte de `PUBLIC_URL` et prend l'IP de la connexion.
- **Suivi** (`apps/api/src/node/monitoring.ts`, `apps/web/src/lib/monitoring.ts`) : visites vers Umami, erreurs vers Bugsink,
  toujours à travers le serveur (`/api/monitoring/*`, publiques). N'envoyer que le modèle d'une page (`/trips/:id`), jamais
  son adresse (jetons d'invitation et de réinitialisation), ni e-mail ni contenu de voyage. Rien n'est envoyé en développement.
- **Base et code communs à D1 et SQLite** : n'utiliser que `prepare`, `bind`, `first`, `all`, `run`, `batch` et `exec`
  (`src/node/sqlite.ts`). Les tests de `test/` tournent sur les deux ; ceux du serveur sont dans `test-node/`.
- **`.dev.vars` et tests** : `@cloudflare/vitest-plugin` charge `apps/api/.dev.vars`. Un test ne doit
  jamais dépendre de ce fichier local : fixer explicitement les bindings concernés
  (ex. `AUTH_SECRET` et `ADMIN_EMAILS` dans `vitest.config.ts`).
- **Photos des lieux (table `step_photos`)** : dans la base. Le
  navigateur réduit l'image (`lib/photos/resize.ts`, 1280 px, 1 Mo au plus), l'API vérifie type
  et signature puis écrit image et `steps.photo_id` dans la même transaction (`routes/photos.ts`).
  `getSteps` ne doit jamais lire `step_photos` (instantané léger). Toute suppression d'étape ou
  de voyage doit aussi supprimer ses lignes de `step_photos`, dans le même lot. Tests d'API :
  `callRaw` (corps binaire) de `test/helpers.ts`.
- **E2E Google My Maps et dossiers** : l'import et l'export passent par le bouton « Google My Maps »
  (encart sous la barre du temps du jour, ou en-tête des idées) puis l'entrée du menu
  (`getByRole('menuitem', { name: /Importer depuis/ })`) ; « Nouveau dossier » d'un jour est dans
  cet encart (`getByTestId('day-under-bar')`).
- **Illustrations des voyages** (`apps/web/src/lib/illustrations/`) : SVG dessinés pour le projet,
  couleurs uniquement `var(--illu-*)` (définies dans `carnet.css`), sans attribut `id`. Une
  nouvelle illustration demande son identifiant dans `core/illustration` et ses deux fichiers
  (`scenes/` 160 × 100, `pictos/` 48 × 48) ; `illustrations.test.ts` le vérifie. En test, Vitest
  ne charge pas le CSS (`?raw` vide) : lire `carnet.css` avec `readFileSync`.
- **Outils WebMCP** (`apps/web/src/lib/webmcp/`, enregistrés par la page voyage) : toute écriture
  passe par `ctx.write` / `ctx.command` (file `apply` / `runCommand` de la page), jamais par un appel
  direct à l'API, et lit l'état par `snap()` (refus si la page affiche un autre voyage). Le
  navigateur ne valide pas les entrées : chaque outil a son schéma Zod. En e2e, Chromium n'a pas
  WebMCP : `e2e/webmcp.spec.ts` installe un `document.modelContext` factice (`addInitScript`).
- **Versions** : TypeScript reste en 6.x (`typescript-eslint` n'accepte pas TS 7), Vitest en 4.x
  (exigé par le plugin Cloudflare).
