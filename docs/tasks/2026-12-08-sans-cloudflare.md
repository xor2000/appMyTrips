# MyTrips entier à la maison, sans Cloudflare

- Date : 2026-12-08
- Type : migration
- Issue : aucune (demande de l'utilisateur)

## Demande

Regrouper les fichiers du site dans un seul dossier du serveur, y déplacer aussi le front et ne plus passer par un tunnel
Cloudflare. Accès choisi : réseau local et VPN ; certificat HTTPS créé à la maison.

## Ce qui a été fait

- `apps/api/src/node/front.ts` : sert le build du front (mémoire, gzip, ETag, fallback SPA).
- `apps/api/src/node/server.ts` et `handler.ts` : HTTPS, seul l'hôte de `PUBLIC_URL` accepté, adresse IP prise sur la
  connexion pour les bannissements.
- Relais (`relay.ts`), `wrangler.prod.jsonc`, `wrangler.e2e.jsonc` et unité du tunnel retirés.
- `deploy/` : tout dans `/srv/mytrips` ; `regrouper.sh` (une fois), `certificat.sh`, un seul `pnpm run deploy`.
- E2e contre le serveur Node.js, sans Worker.

## Choix

- HTTPS fait par Node.js : pas de serveur web à installer ni à mettre à jour en plus.
- Autorité privée limitée à l'adresse du site, sa clé gardée hors du serveur.
- `wrangler.jsonc` conservé pour le développement local et la suite de tests sur workerd.

## Conséquences

- Nouvelle adresse : reconnexion nécessaire, anciens liens d'invitation et de réinitialisation perdus, réglages
  d'affichage du navigateur à refaire.
- Un voyage partagé n'est accessible qu'aux personnes du réseau local ou du VPN.
- WebMCP ne marche plus hors développement : le jeton d'origin trial est lié à l'ancienne adresse.

## Vérifications

- Lint, typecheck, tests unitaires ; e2e 116 sur 117 en parallèle, le délai dépassé passe relancé avec `--workers=1`.
- Répétition dans un conteneur Debian 13 avec systemd : regroupement, installation (deux fois), certificat vérifié par
  `curl`, données du journal WAL reprises, sauvegarde, remise des anciennes unités.
- Bascule le 08/12/2026 : nombres de lignes identiques, certificat accepté par le navigateur, connexion à un vrai compte.
- Redémarrages : site de retour en 22 s après celui de la VM, en 83 s après celui de l'hôte, données intactes.
- Non vérifié : accès par le VPN.
- Après validation : Worker, service VPC, tunnel et anciens dossiers du serveur supprimés ; `regrouper.sh`, devenu sans
  objet, retiré du dépôt.
- Spécification et `CLAUDE.md` relus ensuite : limites et commandes propres à l'ancien hébergement retirées (dont
  `db:migrate:remote`, supprimée : le serveur applique les migrations à son démarrage).

## Reste à faire

- Augmenter `PASSWORD_ITERATIONS` (5000), dimensionné pour l'ancien Worker gratuit.
- Retirer ou renouveler le jeton WebMCP de `app.html`, lié à l'ancienne adresse.
