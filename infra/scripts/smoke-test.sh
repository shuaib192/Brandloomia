#!/usr/bin/env bash
# CI only: starts the production setup with freshly built images and uses it like a customer.
# Usage: smoke-test.sh <empty dir> (images already built as $IMAGE_PREFIX-*:$RELEASE)
# PROXY=nginx tests the shared-server setup, next to another website and another "brandloomia" project.
set -euo pipefail
src=$(cd "$(dirname "$0")/.." && pwd); dir=$1; domain=brandloomia.example.test
mkdir -p "$dir" && cp -r "$src"/. "$dir" && cd "$dir"
scripts/init-env.sh "$domain" test@example.com
age-keygen -o "$dir/key.txt" 2> /dev/null
cat >> .env <<EOF
TLS_MODE=internal
IMAGE_PREFIX=$IMAGE_PREFIX
BACKUP_AGE_PUBLIC_KEY=$(age-keygen -y "$dir/key.txt")
BACKUP_REMOTE=$dir/backups
EOF
trap '[ $? -eq 0 ] || docker compose logs --tail 60 caddy web api worker' EXIT
if [ "${PROXY:-caddy}" = nginx ]; then
  echo COMPOSE_FILE=docker-compose.yml:docker-compose.nginx.yml >> .env
  mkdir -p "$dir/other/brandloomia" "$dir/cert"
  printf 'services:\n  redis:\n    image: redis:8\n' > "$dir/other/brandloomia/compose.yml"
  docker compose --env-file /dev/null -f "$dir/other/brandloomia/compose.yml" up -d
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=$domain" -keyout "$dir/cert/privkey.pem" -out "$dir/cert/fullchain.pem" 2> /dev/null
  printf 'server { listen 443 ssl; listen [::]:443 ssl; server_name other.test; ssl_certificate %s/cert/fullchain.pem; ssl_certificate_key %s/cert/privkey.pem; return 200 "other site"; }\n' "$dir" "$dir" | sudo tee /etc/nginx/sites-enabled/other > /dev/null
  sudo systemctl restart nginx
  sudo scripts/setup-nginx.sh "$domain" "$dir/cert"
fi
SKIP_PULL=1 scripts/deploy.sh "$RELEASE"

app="https://app.$domain"
web() { curl -ksS --retry 5 --retry-all-errors --max-time 30 --resolve "*:443:127.0.0.1" "$@"; }
api() { web -b jar -c jar -H "Origin: $app" -H 'Content-Type: application/json' -f "$@"; }
sql() { docker compose exec -T postgres psql -U postgres -d brandloomia -Atc "$1"; }
is() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected '$3', got '$2'"; exit 1; fi; }
# Reads all its input: "grep -q" stops early, which pipefail would report as a failure.
has() { if grep -F "$2" > /dev/null; then echo "ok   $1"; else echo "FAIL $1: no '$2'"; exit 1; fi; }
code() { web -o /dev/null -w '%{http_code}' "$@"; }

is "home page" "$(code "https://$domain/")" 200
is "login moves to the app address" "$(web -o /dev/null -w '%{redirect_url}' "https://$domain/login")" "$app/login"
is "login page" "$(code "$app/login")" 200
is "database and queue ready" "$(code "$app/api/health/ready")" 200
is "API docs are off" "$(code "$app/api/docs")" 404
is "internal routes are private" "$(code "$app/api/internal/sites/resolve?host=x")" 404
is "internal routes are private when encoded" "$(code "$app/api/%69nternal/sites/resolve?host=x")" 404
is "webhook host reaches the API only for webhooks" "$(code "https://api-hooks.$domain/health")" 404
is "no demo businesses" "$(sql 'SELECT count(*) FROM "Tenant"')" 0

api -o /dev/null -X POST "$app/api/auth/signup" -d '{"name":"Ada","email":"ada@example.com","password":"Test-pass-12345!","tenant":{"name":"Ada Bakery","slug":"ada-bakery"}}'
api -o /dev/null -X POST "$app/api/onboarding" -d '{"templateKey":"classic"}'
web "https://ada-bakery.$domain/" | has "coming soon page" "coming soon"
sql "UPDATE \"User\" SET \"emailVerifiedAt\" = now()" > /dev/null
api -o /dev/null -X POST "$app/api/site/publish" -d '{"note":null}'
web "https://ada-bakery.$domain/" | has "published name" "Ada Bakery"
is "published website" "$(code "https://ada-bakery.$domain/about")" 200
is "unknown website" "$(code "https://nobody-here.$domain/")" 404
web -f -o /dev/null -X POST "https://ada-bakery.$domain/api/storefront/contact-messages" -H "Origin: https://ada-bakery.$domain" \
  -H 'Content-Type: application/json' -d '{"name":"Chidi","email":"chidi@example.com","message":"Hello"}'
api "$app/api/contact-messages" | has "contact message in the dashboard" '"name":"Chidi"'
api -o /dev/null -X PATCH "$app/api/tenants/slug" -d '{"slug":"ada-cakes"}'
is "old address redirects" "$(web -o /dev/null -w '%{http_code} %{redirect_url}' "https://ada-bakery.$domain/about?a=1")" "301 https://ada-cakes.$domain/about?a=1"
is "new address works" "$(code "https://ada-cakes.$domain/about")" 200
is "session cookie is secure" "$(grep -c 'bl_session' jar)-$(awk '/bl_session/ {print $4}' jar)" "1-TRUE"
sleep 5; docker compose logs worker | has "worker handled the signup email" "email (console provider"

if [ "${PROXY:-caddy}" = nginx ]; then
  web "https://other.test/" | has "the other website still works" "other site"
  web "https://unknown.test/" | has "unknown addresses still go to the other website" "other site"
  docker ps --format '{{.Names}}' | has "the other brandloomia project still runs" "brandloomia-redis-1"
  is "app ports are private" "$(docker ps --format '{{.Ports}}' | grep -cE '(0\.0\.0\.0|\[::\]):' || true)" 0
fi

scripts/backup.sh
restored=$(scripts/restore.sh "$dir"/backups/*.age "$dir/key.txt" | awk '/Restored into/ {print $3}')
is "backup restores" "$(docker compose exec -T postgres psql -U postgres -d "$restored" -Atc 'SELECT name FROM "Tenant"')" "Ada Bakery"
docker compose restart api worker web > /dev/null; docker compose up -d --wait
is "still there after a restart" "$(code "https://ada-cakes.$domain/")" 200
docker stats --no-stream --format '{{.Name}} {{.MemUsage}}'
