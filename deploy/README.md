# Serveur de MyTrips

Tout MyTrips (front, API, données) tourne sur un serveur à la maison (VM Debian sous Proxmox), sans Cloudflare.

```
Navigateur (réseau local ou VPN) → https://<adresse du site> → redirection de port de l'hôte
  → serveur : port 8443, Node.js 24 (front + API) + SQLite
```

Le site n'est pas exposé sur Internet : réseau local et VPN seulement. Serveur éteint : le site ne s'ouvre pas. Le
serveur refuse (`421`) tout autre hôte que celui de `PUBLIC_URL`.

## Sur le serveur

Tout est dans `/srv/mytrips`, sauf les unités systemd (`/etc/systemd/system/mytrips*`) et la commande
`/usr/local/sbin/mytrips`.

| Chemin                         | Contenu                                                                |
| ------------------------------ | ---------------------------------------------------------------------- |
| `app/`                         | programme (`server.mjs`, `cli.mjs`, `migrations/`) et front (`front/`) |
| `app.precedent/`               | version d'avant le dernier déploiement                                 |
| `config/env` (600)             | variables ci-dessous                                                   |
| `config/tls.crt`, `tls.key`    | certificat HTTPS et sa clé (600)                                       |
| `data/mytrips.db`              | base SQLite (WAL)                                                      |
| `data/backups/`                | une copie par jour, 14 gardées (`mytrips-backup.timer`)                |
| service `mytrips` (hors `srv`) | journaux : `journalctl -u mytrips`                                     |

Variables de `config/env` :

- `PUBLIC_URL` : adresse du site, sans `/` final ;
- `PORT=8443`, `DB_FILE=/srv/mytrips/data/mytrips.db`, `BACKUP_DIR=/srv/mytrips/data/backups` ;
- `AUTH_SECRET`, `ADMIN_EMAILS`, `GEOAPIFY_API_KEY`, `CONTACT_URL`.

Après une modification : `sudo systemctl restart mytrips`. N'y mettre comme `ADMIN_EMAILS` que l'adresse d'un compte
existant : l'inscription ne vérifie pas les e-mails, une adresse libre donnerait les droits d'administration au premier
qui s'inscrit avec.

Commandes de secours : `sudo mytrips reset-link <email>`, `sudo mytrips unban-ip <ip>`, `sudo mytrips backup`,
`sudo mytrips count`.

Restaurer une sauvegarde : arrêter `mytrips`, mettre de côté `mytrips.db`, `mytrips.db-wal` et `mytrips.db-shm`, copier
la sauvegarde sous le nom `mytrips.db` (propriétaire `mytrips`, mode 600), redémarrer.

## Déployer

`MYTRIPS_SSH` contient les arguments de `ssh` jusqu'au serveur.

```powershell
$env:MYTRIPS_SSH = '-J <hôte> <utilisateur>@<adresse>'
```

```powershell
pnpm run deploy
```

Construit le front et le serveur, les envoie et lance `install.sh` (migrations appliquées au démarrage).

## Certificat

Le cookie de session exige HTTPS. `certificat.sh <adresse IPv4> <dossier>` crée une autorité privée et le certificat du
site. À lancer ailleurs que sur le serveur du site, par exemple sur l'hôte Proxmox :

- `tls.crt` et `tls.key` : à copier dans `/srv/mytrips/config` ;
- `ca.crt` : à installer une fois sur chaque appareil, comme autorité de certification racine ;
- `ca.key` : à garder secrète, hors du serveur et de git.

L'autorité ne vaut que pour l'adresse du site (`nameConstraints`). Le certificat dure 800 jours : relancer le même script
avant la fin, recopier `tls.crt` et `tls.key`, puis redémarrer `mytrips`. Rien à refaire sur les appareils pendant 10 ans.

## Quitter l'installation avec tunnel Cloudflare

Une seule fois, en root sur le serveur : certificat dans `/srv/mytrips/config`, puis `regrouper.sh <adresse du site>`, puis
`install.sh`. `regrouper.sh` copie `/etc/mytrips` et `/var/lib/mytrips` sans les modifier et arrête le tunnel.

Retour arrière : arrêter `mytrips` et `mytrips-backup.timer`, remettre les fichiers de `/root/mytrips-avant-srv`
(unités dans `/etc/systemd/system`, `mytrips` dans `/usr/local/sbin`), `systemctl daemon-reload`, puis
`systemctl enable --now mytrips mytrips-tunnel mytrips-backup.timer`. Les modifications faites depuis le regroupement sont
alors à recopier de `/srv/mytrips/data`. Possible tant que les anciens dossiers, le Worker et le tunnel existent.
