-- LOCAL DEV / CI ONLY. Creates the three database roles from
-- docs/architecture/MULTI-TENANCY.md#database-roles with throwaway passwords
-- that match .env.example. Production roles and passwords are created separately.

CREATE ROLE brandloomia_owner LOGIN PASSWORD 'owner' CREATEDB; -- CREATEDB: Prisma's shadow database
CREATE ROLE brandloomia_app   LOGIN PASSWORD 'app';             -- subject to RLS
CREATE ROLE brandloomia_admin LOGIN PASSWORD 'admin' BYPASSRLS; -- cross-tenant work only

ALTER DATABASE brandloomia OWNER TO brandloomia_owner;
\connect brandloomia
ALTER SCHEMA public OWNER TO brandloomia_owner;

GRANT CONNECT ON DATABASE brandloomia TO brandloomia_app, brandloomia_admin;
GRANT USAGE ON SCHEMA public TO brandloomia_app, brandloomia_admin;

-- Tables/sequences created by migrations (as the owner) are usable by app and admin.
ALTER DEFAULT PRIVILEGES FOR ROLE brandloomia_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO brandloomia_app, brandloomia_admin;
ALTER DEFAULT PRIVILEGES FOR ROLE brandloomia_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO brandloomia_app, brandloomia_admin;
