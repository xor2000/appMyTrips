#!/bin/bash
# Crée le certificat HTTPS du site, signé par une petite autorité privée à installer sur les
# appareils (ca.crt). À lancer ailleurs que sur le serveur du site : ca.key ne doit pas y être copiée.
# Relancé, garde l'autorité et renouvelle seulement le certificat.
# Usage : certificat.sh <adresse IPv4 du site> <dossier>
set -euo pipefail
ip=${1:?adresse IPv4 manquante}
dir=${2:?dossier manquant}
[[ $ip =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || { echo "Adresse IPv4 attendue" >&2; exit 1; }
umask 077
mkdir -p "$dir"
cd "$dir"

if [ ! -f ca.key ]; then
  # nameConstraints : l'autorité ne vaut que pour cette adresse. Même volée, elle ne permet pas
  # d'imiter un autre site sur les appareils qui l'ont installée.
  cat > ca.cnf <<CONF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = MyTrips (autorite de la maison)
[ext]
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
nameConstraints = critical, permitted;IP:$ip/255.255.255.255, permitted;DNS:mytrips.invalid
CONF
  openssl ecparam -name prime256v1 -genkey -noout -out ca.key
  openssl req -x509 -new -sha256 -key ca.key -days 3650 -config ca.cnf -out ca.crt
fi

# 800 jours : Apple refuse les certificats de plus de 825 jours.
# CN : Windows le contrôle comme un nom DNS, il doit donc respecter nameConstraints.
cat > tls.cnf <<CONF
[req]
distinguished_name = dn
prompt = no
[dn]
CN = mytrips.invalid
[ext]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
subjectAltName = IP:$ip
CONF
openssl ecparam -name prime256v1 -genkey -noout -out tls.key
openssl req -new -sha256 -key tls.key -config tls.cnf -out tls.csr
openssl x509 -req -sha256 -in tls.csr -CA ca.crt -CAkey ca.key -set_serial "0x$(openssl rand -hex 16)" \
  -days 800 -extfile tls.cnf -extensions ext -out tls.crt
rm -f tls.csr tls.cnf ca.cnf
openssl verify -CAfile ca.crt -verify_ip "$ip" tls.crt
openssl x509 -in tls.crt -noout -enddate
