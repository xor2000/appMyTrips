# Retrait de WebMCP

- Date : 2026-12-08
- Type : autre (retrait de fonctionnalité)
- Issue : aucune (demande de l'utilisateur)

## Demande

Supprimer tout ce qui concerne WebMCP : le protocole est encore en préversion.

## Ce qui a été fait

- Supprimés : `apps/web/src/lib/webmcp/` (outils, enregistrement, tests), `e2e/webmcp.spec.ts`, le jeton d'origin trial de
  `app.html` et l'enregistrement des outils par la page voyage.
- Spécification et `CLAUDE.md` nettoyés.

## Décisions et pourquoi

- Corrections de la page voyage arrivées avec WebMCP **gardées** : `apply` renvoie `false` après un conflit de version, donc
  rien n'entre dans l'historique Ctrl+Z et le message de conflit reste affiché.
- Fiche `2026-12-06-webmcp.md` gardée comme historique, comme pour les autres retraits. Le code se retrouve dans git
  (`2c1c766`, `1f65a42`) si le protocole se stabilise.

## Tests et vérifications

- Lint, typecheck, tests unitaires et e2e (116 sur 116) ; aucune mention restante hors des fiches.

## Reste à faire

Rien.
