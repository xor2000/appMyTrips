#!/bin/bash
# Installe ou met à jour MyTrips dans /srv/mytrips, à lancer en root dans le dossier déposé sur le
# serveur (dist/, build/ et deploy/). Idempotent : ne touche ni à la base ni à la configuration.
# Prérequis : Node.js 24, config/env, config/tls.crt et config/tls.key (deploy/README.md).
set -euo pipefail
cd "$(dirname "$0")/.."
S=/srv/mytrips
test -f dist/server.mjs
test -f build/index.html
for f in env tls.crt tls.key; do
  test -f "$S/config/$f" || { echo "$S/config/$f manquant (deploy/README.md)" >&2; exit 1; }
done

id mytrips >/dev/null 2>&1 || useradd --system --home-dir "$S/data" --shell /usr/sbin/nologin mytrips
install -d -m 755 "$S"
install -d -m 700 "$S/config"
chown root:root "$S/config"/*
chmod 600 "$S/config"/*
install -d -o mytrips -g mytrips -m 700 "$S/data"

rm -rf "$S/app.nouveau"
cp -r dist "$S/app.nouveau"
cp -r build "$S/app.nouveau/front"
chown -R root:root "$S/app.nouveau"
chmod -R u=rwX,go=rX "$S/app.nouveau"

install -m 644 deploy/mytrips.service deploy/mytrips-backup.service deploy/mytrips-backup.timer \
  /etc/systemd/system/
install -m 755 deploy/mytrips /usr/local/sbin/mytrips
systemctl daemon-reload

# Version précédente gardée dans app.precedent.
rm -rf "$S/app.precedent"
[ ! -d "$S/app" ] || mv "$S/app" "$S/app.precedent"
mv "$S/app.nouveau" "$S/app"

systemctl enable mytrips.service mytrips-backup.timer
systemctl restart mytrips.service
systemctl start mytrips-backup.timer

url=$(sed -n 's/^PUBLIC_URL=//p' "$S/config/env")
port=$(sed -n 's/^PORT=//p' "$S/config/env")
host=${url#https://}
for _ in 1 2 3 4 5 6 7 8 9 10; do
  # -k : le certificat est au nom de l'adresse du site, pas de 127.0.0.1.
  code=$(curl -sk -o /dev/null -w '%{http_code}' -H "Host: $host" "https://127.0.0.1:$port/api/health" || true)
  [ "$code" = 200 ] && echo "MyTrips en service : $url" && exit 0
  sleep 1
done
echo "MyTrips ne répond pas : journalctl -u mytrips" >&2
exit 1
