#!/usr/bin/env bash
# Writes /srv/brandloomia/.env with fresh random passwords. Usage: init-env.sh <domain> <your email>
set -euo pipefail
cd "$(dirname "$0")/.."
[ $# -eq 2 ] || { echo "Usage: $0 <domain, e.g. brandloomia.com> <your email>"; exit 1; }
[ ! -e .env ] || { echo ".env already exists; not touching it."; exit 1; }
hex() { openssl rand -hex 24; }
umask 077
cat > .env <<EOF
# Brandloomia production settings. Secret: never share or commit. Keep a copy in a password manager.
# If a value contains \$ or #, put it in 'single quotes'.
ROOT_DOMAIN=$1
ACME_EMAIL=$2
IMAGE_PREFIX=ghcr.io/shuaib192/brandloomia
RELEASE=none
# Only on a server where nginx already serves other websites:
# COMPOSE_FILE=docker-compose.yml:docker-compose.nginx.yml

# Made for you. Don't change these after the first start.
POSTGRES_SUPERUSER_PASSWORD=$(hex)
DB_OWNER_PASSWORD=$(hex)
DB_APP_PASSWORD=$(hex)
DB_ADMIN_PASSWORD=$(hex)
SESSION_SECRET=$(openssl rand -hex 32)
ENCRYPTION_KEY=$(openssl rand -base64 32)

# --- Fill these in, removing the "# " at the start of the line ---
# Cloudflare token that may edit DNS for this domain only (needed for HTTPS)
# CLOUDFLARE_API_TOKEN=
# AI builder: console.groq.com/keys
# GROQ_API_KEY=
# Email. Without it, nobody gets their confirmation email and nobody can publish.
# EMAIL_PROVIDER=smtp
# EMAIL_FROM="Brandloomia <no-reply@$1>"
# SMTP_HOST=
# SMTP_PORT=587
# SMTP_USER=
# SMTP_PASSWORD=
# Pictures: Cloudflare R2
# STORAGE_PROVIDER=r2
# STORAGE_R2_ACCOUNT_ID=
# STORAGE_BUCKET=brandloomia-media
# STORAGE_ACCESS_KEY_ID=
# STORAGE_SECRET_ACCESS_KEY=
# STORAGE_PUBLIC_URL=https://media.$1
# Later: payments
# PAYSTACK_SECRET_KEY=
# Backups (scripts/backup.sh)
# BACKUP_AGE_PUBLIC_KEY=
# BACKUP_REMOTE=backups:brandloomia-backups/postgres/daily
# BACKUP_HEARTBEAT_URL=
EOF
echo "Wrote $(pwd)/.env — now open it and fill in the last part."
