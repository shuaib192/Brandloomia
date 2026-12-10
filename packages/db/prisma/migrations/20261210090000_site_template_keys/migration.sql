-- SITE-1: template keys follow docs/architecture/SITE-BUILDER.md (classic | storefront | creative).
-- The old default 'classic-business' becomes 'classic'.
--
-- "Site" has FORCE ROW LEVEL SECURITY, so even this owner role sees no rows without
-- app.tenant_id. The data fix lifts FORCE for its own statement only, inside one transaction.
BEGIN;

ALTER TABLE "Site" ALTER COLUMN "templateKey" SET DEFAULT 'classic';

ALTER TABLE "Site" NO FORCE ROW LEVEL SECURITY;
UPDATE "Site" SET "templateKey" = 'classic' WHERE "templateKey" = 'classic-business';
ALTER TABLE "Site" FORCE ROW LEVEL SECURITY;

ALTER TABLE "Site" ADD CONSTRAINT "Site_templateKey_check"
  CHECK ("templateKey" IN ('classic', 'storefront', 'creative'));

COMMIT;
