#!/bin/bash
# Une seule fois : copie l'ancienne installation (/opt, /etc, /var/lib) dans /srv/mytrips et arrête
# le tunnel Cloudflare. À lancer en root, avant install.sh. Les anciens dossiers ne sont pas modifiés.
# Usage : regrouper.sh <adresse du site>, par exemple https://192.0.2.10
# Le certificat et sa clé doivent déjà être dans /srv/mytrips/config.
set -euo pipefail
url=${1:?adresse du site manquante}
[[ $url =~ ^https://[^/]+$ ]] || { echo "Adresse attendue : https://hôte, sans / final" >&2; exit 1; }
S=/srv/mytrips
[ ! -e "$S/data" ] || { echo "$S/data existe déjà" >&2; exit 1; }
test -f "$S/config/tls.crt"
test -f "$S/config/tls.key"
test -f /etc/mytrips/env
test -f /var/lib/mytrips/mytrips.db

# Unités d'avant, pour le retour arrière (deploy/README.md).
A=/root/mytrips-avant-srv
mkdir -m 700 "$A"
cp -p /etc/systemd/system/mytrips* /usr/local/sbin/mytrips "$A/"

systemctl disable --now mytrips-backup.timer mytrips.service mytrips-tunnel.service
rm /etc/systemd/system/mytrips-tunnel.service
systemctl daemon-reload

# Service arrêté : la base, son journal (-wal) et les sauvegardes sont copiés ensemble.
cp -a /var/lib/mytrips "$S/data.partiel"
mv "$S/data.partiel" "$S/data"
umask 077
sed -e '/^RELAY_KEY=/d' -e '/^PUBLIC_URL=/d' -e 's#^PORT=.*#PORT=8443#' \
  -e 's#=/var/lib/mytrips#=/srv/mytrips/data#' /etc/mytrips/env > "$S/config/env"
tail -c1 "$S/config/env" | grep -q . && echo >> "$S/config/env"
echo "PUBLIC_URL=$url" >> "$S/config/env"
usermod --home "$S/data" mytrips
echo "Données et configuration copiées dans $S : lancer install.sh"
