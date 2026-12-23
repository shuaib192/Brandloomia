#!/usr/bin/env bash
# Restores a backup into a separate database, never over the live one (docs/operations/BACKUPS.md).
# Usage: restore.sh <file.dump.age> <age key file>
set -euo pipefail
file=$(realpath "$1"); key=$(realpath "$2")
cd "$(dirname "$0")/.."
db="brandloomia_restore_$(date -u +%Y%m%d%H%M%S)"
docker compose exec -T postgres createdb -U postgres -O brandloomia_owner "$db"
age -d -i "$key" "$file" | docker compose exec -T postgres pg_restore -U postgres -d "$db" --exit-on-error
echo "Restored into $db"
