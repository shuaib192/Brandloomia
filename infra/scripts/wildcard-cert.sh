#!/usr/bin/env bash
# Shared server, run as root: an HTTPS certificate for <domain> and *.<domain>, for a DNS host without
# automatic updates. Shows the TXT records to add, then waits for them. Lasts 90 days: run it again before.
# Usage: wildcard-cert.sh <domain> [your email] (no email needed if certbot is already used here)
set -euo pipefail
if [ "${CERTBOT_VALIDATION:-}" ]; then # certbot calling back, once for each record
  # The daily automatic renewal can't add records: fail at once instead of holding up the other websites.
  [ "${WILDCARD_RECORDS:-}" ] || { echo "Renew this one by hand with wildcard-cert.sh"; exit 1; }
  echo "$CERTBOT_VALIDATION" >> "$WILDCARD_RECORDS"
  [ "$CERTBOT_REMAINING_CHALLENGES" = 0 ] || exit 0
  { echo "Add these TXT records, all with the name _acme-challenge.$CERTBOT_DOMAIN:"; sed 's/^/  /' "$WILDCARD_RECORDS"; echo "Waiting up to 6 hours..."; } >> "$WILDCARD_RECORDS.log"
  for _ in $(seq 1440); do
    # +trace asks the domain's own name servers; others may repeat an old answer for hours.
    found=$(dig +trace +nodnssec TXT "_acme-challenge.$CERTBOT_DOMAIN" || true)
    missing=0
    while read -r value; do case "$found" in *"$value"*) ;; *) missing=1 ;; esac; done < "$WILDCARD_RECORDS"
    [ "$missing" = 1 ] || { sleep 180; exit 0; } # new records take a while to reach every name server
    sleep 15
  done
  echo "The records never appeared." >> "$WILDCARD_RECORDS.log"; exit 1
fi
[ $# -ge 1 ] || { echo "Usage: $0 <domain> [your email]"; exit 1; }
WILDCARD_RECORDS=$(mktemp); export WILDCARD_RECORDS
# certbot keeps what the callback prints to itself, so it goes through a file.
touch "$WILDCARD_RECORDS.log"; tail -f "$WILDCARD_RECORDS.log" & trap 'kill %1; rm -f "$WILDCARD_RECORDS" "$WILDCARD_RECORDS.log"' EXIT
certbot certonly --manual --preferred-challenges dns --manual-auth-hook "$(realpath "$0")" \
  --non-interactive --agree-tos ${2:+-m "$2"} --cert-name "$1" -d "$1" -d "*.$1"
