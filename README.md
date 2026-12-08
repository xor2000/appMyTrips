# MyTrips

Application web **desktop** pour organiser un voyage : liste des voyages, timeline des
étapes par jour, trajets entre étapes et carte. Front SvelteKit sur Cloudflare, API Hono sur Node.js et SQLite.

Feuille de route : épique [#1](https://github.com/xor2000/appMyTrips/issues/1) (lots 0 à 7).
Spécification : [docs/specification.md](docs/specification.md).

## Prérequis

- Node.js 22 ou plus (24 recommandé, voir `.nvmrc`)
- pnpm (version fixée par `packageManager` dans `package.json`, activée par Corepack)

## Installation

```bash
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
```

`apps/api/.dev.vars` (ignoré par git) définit `AUTH_SECRET` (signature des captchas) et
`ADMIN_EMAILS` (administrateurs, e-mails séparés par des virgules). En local, créer son compte sur
`/connexion` (onglet « Créer un compte ») avec un e-mail de `ADMIN_EMAILS` pour accéder à `/admin`.

Créer ou mettre à jour la base D1 locale (à refaire après chaque nouvelle migration) :

```bash
pnpm --filter @mytrips/api db:migrate:local
```

## Développement

```bash
pnpm dev
```

- Front : http://localhost:5173 (Vite). Les appels `/api` sont relayés vers le Worker local.
- API : http://localhost:8787 (`wrangler dev`).

La recherche de lieux utilise Photon (`https://photon.komoot.io`) via l'API ; la variable `PHOTON_URL`
de `apps/api/.dev.vars` permet d'en changer.

La découverte de lieux (bouton « Explorer » de la carte) interroge Overpass, puis Geoapify en
secours. Variables de `apps/api/.dev.vars` (toutes facultatives) :

- `OVERPASS_URLS` : instances Overpass séparées par des virgules (défaut : `overpass-api.de`, puis
  `overpass.private.coffee`) ;
- `GEOAPIFY_API_KEY` : clé Geoapify (gratuite, 3 000 crédits par jour). Sans elle, pas de secours
  quand Overpass est saturé.

Les trajets sont calculés par l'API :

- voiture, vélo, marche : OSRM, serveurs publics de FOSSGIS (https://routing.openstreetmap.de),
  sans clé (une requête par seconde au plus). En cas d'erreur, la durée est estimée ;
- bus, train : Transitous, sans clé. Sa politique d'usage impose un projet open source publié,
  un usage non commercial et un contact dans le User-Agent : `CONTACT_URL` (URL du projet) ;
- avion, ferry : calcul local.

Si le port 8787 est déjà pris, lancer l'API sur un autre port et indiquer son URL au front :

```bash
pnpm --filter @mytrips/api exec wrangler dev --port 8797
MYTRIPS_API_URL=http://localhost:8797 pnpm --filter @mytrips/web dev
```

Pour tester le site tel qu'en production (fallback SPA), servir le build par le Worker :

```bash
pnpm build
pnpm --filter @mytrips/api exec wrangler dev
```

## Scripts

| Commande          | Rôle                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `pnpm dev`        | Front Vite + Worker local                                                                  |
| `pnpm build`      | Build de production du front (`apps/web/build`, servi par le Worker)                       |
| `pnpm test`       | Tests unitaires (Vitest) de `packages/core`, `apps/api` et `apps/web`                      |
| `pnpm test:e2e`   | Tests end-to-end (Playwright) à travers le relais et l'API Node.js                         |
| `pnpm lint`       | ESLint + vérification Prettier                                                             |
| `pnpm format`     | Formatage Prettier                                                                         |
| `pnpm typecheck`  | TypeScript (tsc, svelte-check) sur tout le monorepo                                        |
| `pnpm run deploy` | Build puis déploiement du front et du relais (`pnpm deploy` seul est une commande de pnpm) |

Avant le premier `pnpm test:e2e` : `pnpm exec playwright install chromium`.

## Structure

```
apps/web       SvelteKit 3 (SPA, adapter-static)
apps/api       API Hono : serveur Node.js (production), Worker local, relais Cloudflare
packages/core  Logique métier partagée (schémas Zod, plus tard horaires, GPX…)
e2e            Tests Playwright
docs           Spécification et journal des tâches (docs/tasks)
```

## Déploiement

Le Worker `mytrips` (https://mytrips.dev-workshop-net.workers.dev) sert le front et relaie `/api/*`, par un tunnel
Cloudflare, vers l'API Node.js et sa base SQLite hébergées à la maison. Déploiement, secrets, sauvegardes, commandes de
secours et retour arrière : [deploy/README.md](deploy/README.md).

- `pnpm run deploy:api` : API du serveur (migrations comprises) ;
- `pnpm run deploy` : front et relais (et non `pnpm deploy`, commande intégrée de pnpm).

Ne pas activer Cloudflare Access sur le Worker : il bloquerait les liens d'invitation et de réinitialisation pour les
personnes sans compte Cloudflare.

En local, `pnpm --filter @mytrips/api run reset-link <email> --local` et `unban-ip <ip> --local` agissent sur la base de
développement.

## Licence

[MIT](LICENSE).
