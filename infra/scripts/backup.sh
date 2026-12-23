#!/usr/bin/env bash
# Nightly database backup, encrypted and sent off the server (docs/operations/BACKUPS.md).
set -euo pipefail
cd "$(dirname "$0")/.."
setting() { sed -n "s/^$1=//p" .env | tail -1 | tr -d "\"'"; }
key=$(setting BACKUP_AGE_PUBLIC_KEY); remote=$(setting BACKUP_REMOTE); heartbeat=$(setting BACKUP_HEARTBEAT_URL)
[ "$key" ] && [ "$remote" ] || { echo "Set BACKUP_AGE_PUBLIC_KEY and BACKUP_REMOTE in .env"; exit 1; }

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
file="$work/brandloomia-$(date -u +%Y-%m-%dT%H%M%SZ).dump.age"
# Encrypted as it is written: no readable copy ever touches the disk.
docker compose exec -T postgres pg_dump -U postgres -d brandloomia -Fc | age -r "$key" -o "$file"
rclone copy "$file" "$remote"
[ -z "$heartbeat" ] || curl -fsS "$heartbeat" > /dev/null
echo "Backed up $(basename "$file")"
