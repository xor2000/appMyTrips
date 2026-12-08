# Suivi des visites (Umami) et des erreurs (Bugsink)

- Date : 2026-12-08
- Type : fonctionnalité
- Issue : aucune (demande de l'utilisateur)

## Demande

Relier MyTrips aux services de suivi déjà installés à la maison.

## Ce qui a été fait

- `apps/api/src/node/monitoring.ts` : `POST /api/monitoring/view` et `/error`, transmis à Umami et à Bugsink ; erreurs
  imprévues de l'API et du processus signalées aussi. Sans configuration, rien n'est envoyé.
- `apps/web/src/lib/monitoring.ts`, `hooks.client.ts`, `+layout.svelte` : une visite par page ouverte, erreurs non
  interceptées.
- `deploy/mytrips.service` : `--enable-source-maps`, pour des piles lisibles côté serveur.

## Choix

- Le navigateur ne parle qu'au site : les services de suivi restent injoignables de l'extérieur et aucun script tiers n'est
  chargé.
- Modèle de page (`/trips/:id`) à la place de l'adresse : les liens d'invitation et de réinitialisation contiennent un jeton.
- Envoi écrit à la main plutôt que le SDK de Sentry : un seul format à produire, aucune dépendance ajoutée.
- Routes publiques (la page de connexion est suivie) : même origine exigée, 32 Ko au plus, 120 visites et 30 erreurs par
  minute, réponse sans attendre le service de suivi.
- Erreurs ignorées : réseau coupé, requête annulée, réponse d'erreur de l'API.

## Vérifications

- Lint, typecheck, tests unitaires et e2e (118 sur 118).
- En production, avec un navigateur automatisé : deux visites dans Umami et une erreur volontaire du front dans Bugsink, sans
  le jeton de l'adresse.
- Non vérifié en production : une erreur de l'API (couverte par les tests seulement).
