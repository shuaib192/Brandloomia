#!/usr/bin/env bash
# Runs on the server: deploy.sh <release>. To go back, run it with the previous release.
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -eq 1 ] || { echo "Usage: $0 <release>"; exit 1; }
previous=$(grep -E '^RELEASE=' .env | cut -d= -f2-)
export RELEASE="$1"

[ "${SKIP_PULL:-}" ] || docker compose --profile tools pull --quiet caddy web api worker tools
docker compose up -d --wait postgres redis
docker compose run --rm tools pnpm db:migrate
docker compose run --rm tools pnpm --filter @brandloomia/db check-rls
docker compose run --rm tools pnpm db:seed # plans only; never overwrites edits
docker compose up -d --wait --remove-orphans

# Saved last, so plain "docker compose" commands use the release that is really running.
sed -i "s|^RELEASE=.*|RELEASE=$RELEASE|" .env
docker image prune -af --filter "until=168h" > /dev/null
echo "Deployed $RELEASE (before: $previous)"
