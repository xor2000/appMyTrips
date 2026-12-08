#!/bin/bash
# Installe ou met à jour l'API, à lancer en root dans le dossier déposé sur le serveur (dist/ et
# deploy/). Idempotent : ne touche ni à la base ni aux secrets. Prérequis : Node.js 24, cloudflared.
set -euo pipefail
cd "$(dirname "$0")/.."
test -f dist/server.mjs
test -f /etc/mytrips/env

id mytrips >/dev/null 2>&1 || useradd --system --home-dir /var/lib/mytrips --shell /usr/sbin/nologin mytrips
install -d -o mytrips -g mytrips -m 700 /var/lib/mytrips

rm -rf /opt/mytrips.nouveau
cp -r dist /opt/mytrips.nouveau
chown -R root:root /opt/mytrips.nouveau
chmod -R u=rwX,go=rX /opt/mytrips.nouveau

install -m 644 deploy/mytrips.service deploy/mytrips-tunnel.service \
  deploy/mytrips-backup.service deploy/mytrips-backup.timer /etc/systemd/system/
install -m 755 deploy/mytrips /usr/local/sbin/mytrips
systemctl daemon-reload

# Version précédente gardée dans /opt/mytrips.precedent.
rm -rf /opt/mytrips.precedent
[ ! -d /opt/mytrips ] || mv /opt/mytrips /opt/mytrips.precedent
mv /opt/mytrips.nouveau /opt/mytrips

systemctl enable mytrips.service mytrips-backup.timer
systemctl restart mytrips.service
systemctl start mytrips-backup.timer
for _ in 1 2 3 4 5 6 7 8 9 10; do
  # 403 : le serveur répond et exige la clé du relais.
  code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/api/health || true)
  [ "$code" = 403 ] && echo "API en service" && exit 0
  sleep 1
done
echo "L'API ne répond pas : journalctl -u mytrips" >&2
exit 1
