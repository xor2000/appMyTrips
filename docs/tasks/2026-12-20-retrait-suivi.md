# Retrait du suivi (Umami et Bugsink)

- Date : 2026-12-20
- Type : autre (retrait de fonctionnalité)
- Issue : aucune (demande de l'utilisateur)

## Demande

Retirer tout le suivi des visites (Umami) et des erreurs (Bugsink) : les deux services ont été supprimés de la maison.

## Ce qui a été fait

- Supprimés : `apps/api/src/node/monitoring.ts` et son test, `apps/web/src/lib/monitoring.ts` et son test,
  `apps/web/src/hooks.client.ts`, `e2e/monitoring.spec.ts`.
- `apps/api/src/node/handler.ts` et `server.ts` : plus de routes `/api/monitoring/*`, plus de `app.onError` ni
  d'écouteur `uncaughtException`. Le code revient à son état d'avant `be015af`.
- `apps/web/src/routes/+layout.svelte` : plus d'envoi de visite à chaque page.
- `CLAUDE.md`, `deploy/README.md` (variables `UMAMI_URL`, `UMAMI_WEBSITE_ID`, `SENTRY_DSN`) et `docs/specification.md`
  (routes publiques, surface API, limites connues) nettoyés.

## Décisions et pourquoi

- `app.onError` retiré plutôt que gardé : le gestionnaire par défaut de Hono fait la même chose (réponse d'une
  `HTTPException`, sinon `console.error` et `500 Internal Server Error`).
- Écouteur `uncaughtException` retiré : sans lui, Node.js écrit l'erreur et quitte avec le code 1, et systemd relance le
  service, comme avant.
- `--enable-source-maps` **gardé** dans `deploy/mytrips.service` : il rend lisibles les piles de `journalctl -u mytrips`,
  qui sont désormais le seul endroit où lire les erreurs de l'API.
- Fiche `2026-12-08-suivi-umami-bugsink.md` gardée comme historique ; le code se retrouve dans git (`be015af`).
- Un onglet resté ouvert sur l'ancienne version du front peut encore appeler `/api/monitoring/*` : il reçoit un `401`,
  ignoré (l'envoi passait par un `fetch` direct, pas par le gestionnaire de `401` de `lib/api.ts`).

## Tests et vérifications

- `apps/api/test-node/handler.test.ts` : « n'a plus de route publique de suivi » (`401` sur `/api/monitoring/view` et
  `/error`), vu en échec avant le retrait (`204`).
- Lint, typecheck, build : sans erreur. Tests unitaires : 1 493 sur 1 493 (core, API sur Workers puis sur Node.js et SQLite, web).
- E2E : 114 sur 115 en parallèle ; l'échec (`wiki.spec.ts`, « À propos » dans la découverte) passe seul avec
  `--workers=1` (7 sur 7) : délai sous charge, sans lien avec ce retrait.
- Aucune mention de `monitoring`, Umami, Bugsink ou Sentry hors des fiches `docs/tasks/`.

## Revue

Auto-revue du diff : retour exact à l'état d'avant `be015af` pour `handler.ts`, `server.ts` et `+layout.svelte`. Revue
indépendante sautée : retrait sans logique nouvelle.

## Mise en production

Fusionné le 20/12/2026 (PR #97) et déployé le même jour : service `mytrips` actif après redémarrage. Aucune des
variables `UMAMI_URL`, `UMAMI_WEBSITE_ID` et `SENTRY_DSN` n'était présente dans `/srv/mytrips/config/env`.

## Reste à faire

Rien.
