# Serveur de l'API

Depuis le 08/12/2026, l'API et les données sont hébergées à la maison (VM Debian sous Proxmox) ; Cloudflare ne sert
plus que le front et le relais.

```
Navigateur → Worker « mytrips » (front, relais de /api/*)
  → Workers VPC, service « mytrips-api » → tunnel Cloudflare « mytrips-sites » (sortant)
    → serveur : 127.0.0.1:8787, Node.js 24 + SQLite
```

L'API n'a pas d'adresse publique. Elle refuse (403) toute requête sans `RELAY_KEY`, partagée entre le Worker (secret)
et le serveur. Serveur éteint ou tunnel coupé : le front s'affiche, l'API répond `503 unavailable`.

## Déployer

Serveur d'abord s'il y a une migration ou une nouvelle route, puis le Worker. `MYTRIPS_SSH` contient les arguments de
`ssh` jusqu'au serveur.

```powershell
$env:MYTRIPS_SSH = '-J <hôte> <utilisateur>@<adresse>'
```

```powershell
pnpm run deploy:api
```

```powershell
pnpm run deploy
```

`deploy:api` construit `apps/api/dist`, l'envoie et lance `install.sh` : migrations appliquées au démarrage, version
précédente gardée dans `/opt/mytrips.precedent`.

## Sur le serveur

| Chemin                               | Contenu                                                              |
| ------------------------------------ | -------------------------------------------------------------------- |
| `/opt/mytrips`                       | code (`server.mjs`, `cli.mjs`, migrations)                           |
| `/var/lib/mytrips/mytrips.db`        | base SQLite (WAL)                                                    |
| `/var/lib/mytrips/backups`           | une copie par jour, 14 gardées (`mytrips-backup.timer`)              |
| `/etc/mytrips/env` (600)             | `RELAY_KEY`, `AUTH_SECRET`, `ADMIN_EMAILS`, `GEOAPIFY_API_KEY`, etc. |
| `/etc/mytrips/tunnel-token` (600)    | jeton du tunnel                                                      |
| services `mytrips`, `mytrips-tunnel` | API et `cloudflared` ; journaux : `journalctl -u mytrips`            |

Après une modification de `env` : `sudo systemctl restart mytrips`. N'y mettre comme `ADMIN_EMAILS` que l'adresse d'un
compte existant : l'inscription ne vérifie pas les e-mails, une adresse libre donnerait les droits d'administration au
premier qui s'inscrit avec.

Commandes de secours : `sudo mytrips reset-link <email>`, `sudo mytrips unban-ip <ip>`, `sudo mytrips backup`,
`sudo mytrips count`.

Restaurer une sauvegarde : arrêter `mytrips`, mettre de côté `mytrips.db`, `mytrips.db-wal` et `mytrips.db-shm`, copier
la sauvegarde sous le nom `mytrips.db` (propriétaire `mytrips`, mode 600), redémarrer.

## Maintenance

`pnpm --filter @mytrips/api exec wrangler deploy -c wrangler.prod.jsonc --var MAINTENANCE:1` fait répondre `503
maintenance` à toute l'API ; `pnpm run deploy` la rouvre.

## Revenir sur Cloudflare D1

La base D1 `mytrips` et les secrets `ADMIN_EMAILS`, `AUTH_SECRET` et `GEOAPIFY_API_KEY` du Worker ont été supprimés le
08/12/2026 : `wrangler rollback` vers une version d'avant la bascule ne suffit plus. Il faudrait recréer une base D1, y
importer les données de la base SQLite, ressaisir les secrets et redéployer l'ancien Worker. Retour non testé.
