# API et données hébergées à la maison

- Date : 2026-12-08
- Type : migration
- Issue : aucune (demande de l'utilisateur)

## Demande

Déplacer l'API (Worker) et la base D1 sur le serveur Proxmox de la maison, le front restant sur Cloudflare et joignant
l'API par un tunnel Cloudflare. R2 n'était pas utilisé.

## Ce qui a été fait

- `apps/api/src/node/` : serveur Node.js, adaptateur de l'interface D1 sur `node:sqlite`, migrations (table
  `d1_migrations` de Wrangler), sauvegarde, import d'un export D1, commandes d'administration.
- `apps/api/src/relay.ts` : Worker de production, qui relaie `/api/*` par Workers VPC avec une clé partagée, l'hôte
  public (contrôle CSRF) et l'IP du visiteur (bannissements).
- `wrangler.prod.jsonc` pour la production ; `wrangler.jsonc` (renommé `mytrips-local`) pour le développement et les tests.
- `deploy/` : unités systemd, installation, déploiement, documentation.
- Cause des échecs de la fiche « Informations » journalisée ; messages du front pour `unavailable` et `maintenance`.

## Choix

- Relais plutôt qu'appel direct du tunnel par le navigateur : même origine, donc cookie `__Host-` et CSRF inchangés, et
  pas besoin d'un domaine géré par Cloudflare. Même montage que myTraces.
- `node:sqlite` plutôt qu'un paquet natif : rien à compiler sur le serveur. Module encore expérimental dans Node.js.

## Vérifications

- Suite d'API complète sur workerd et sur Node.js + SQLite ; e2e à travers le relais et le serveur Node.js (115 sur 117
  en parallèle, les deux délais dépassés passent relancés avec `--workers=1`).
- Essai sur une copie de D1 avec un Worker séparé, supprimé depuis : écriture, photo de 700 Ko relue à l'identique,
  conflit de version, géocodage, itinéraire, IP réelle enregistrée malgré un en-tête usurpé, `503` API ou tunnel arrêté.
- Bascule : API en maintenance, export, import, nombres de lignes et tailles identiques à D1. Retour de l'API 19 s après
  la fin du redémarrage de la VM.
- Site ouvert en production par l'utilisateur avec une session d'avant la bascule ; aucune nouvelle connexion par mot de
  passe constatée ce jour-là.
- Non vérifié : découverte de lieux (Overpass saturé ce jour-là) ; retour à D1.
- Après validation : base D1 de production et anciens secrets du Worker supprimés, export contrôlé et gardé hors du dépôt.

## Reste à faire

- Passer sur un serveur permanent : le site est indisponible quand le serveur actuel est arrêté.
