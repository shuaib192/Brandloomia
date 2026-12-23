#!/bin/bash
# Runs once, when the database is first created. Same roles as ../postgres-init, with real passwords.
set -euo pipefail
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v owner_pw="$DB_OWNER_PASSWORD" -v app_pw="$DB_APP_PASSWORD" -v admin_pw="$DB_ADMIN_PASSWORD" <<'SQL'
CREATE ROLE brandloomia_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE brandloomia_app   LOGIN PASSWORD :'app_pw';             -- subject to RLS
CREATE ROLE brandloomia_admin LOGIN PASSWORD :'admin_pw' BYPASSRLS; -- cross-tenant work only
ALTER DATABASE brandloomia OWNER TO brandloomia_owner;
ALTER SCHEMA public OWNER TO brandloomia_owner;
SQL
