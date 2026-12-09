-- LOCAL DEV / CI ONLY. Creates the three database roles from
-- docs/architecture/MULTI-TENANCY.md#database-roles with throwaway passwords that match
-- .env.example. Table/schema grants live in the first Prisma migration, so they apply to
-- every database the migrations run against (including the brandloomia_test database).

CREATE ROLE brandloomia_owner LOGIN PASSWORD 'owner' CREATEDB; -- CREATEDB: Prisma shadow DB + test DB
CREATE ROLE brandloomia_app   LOGIN PASSWORD 'app';             -- subject to RLS
CREATE ROLE brandloomia_admin LOGIN PASSWORD 'admin' BYPASSRLS; -- cross-tenant work only

ALTER DATABASE brandloomia OWNER TO brandloomia_owner;
\connect brandloomia
ALTER SCHEMA public OWNER TO brandloomia_owner;
