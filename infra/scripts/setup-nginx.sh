#!/usr/bin/env bash
# Shared server, run as root: adds Brandloomia to nginx without touching the other websites.
# Usage: setup-nginx.sh <domain> [certificate folder]
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -ge 1 ] || { echo "Usage: $0 <domain> [certificate folder]"; exit 1; }
domain=$1; cert=${2:-/etc/letsencrypt/live/$domain}
# "zz": nginx answers unknown addresses with the first site it reads, and that must stay as it was.
name=zz-brandloomia-app; site=/etc/nginx/sites-available/$name; link=/etc/nginx/sites-enabled/$name
[ -e "$cert/fullchain.pem" ] || { echo "No certificate in $cert. Run wildcard-cert.sh first."; exit 1; }
nginx -t 2> /dev/null || { echo "nginx has a problem already; not changing anything."; nginx -t; exit 1; }

old=$(mktemp); had=
if [ -e "$site" ]; then cp "$site" "$old"; had=1; fi
sed -e "s|@DOMAIN@|$domain|g" -e "s|@CERT@|$cert|g" nginx/site.conf > "$site"
ln -sfn "$site" "$link"
if ! nginx -t; then
  if [ "$had" ]; then cp "$old" "$site"; else rm "$link" "$site"; fi
  echo "nginx refused the new settings, so they were taken out again. Nothing changed."; exit 1
fi
rm "$old"
nginx -s reload
echo "nginx now serves $domain and *.$domain"
