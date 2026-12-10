-- Blog posts publish one at a time (SITE-BUILDER.md#draft-vs-live): the live copy lives on
-- the row, separate from the draft fields. NULLs are distinct, so only live posts compete
-- for a public address.
ALTER TABLE "Post" ADD COLUMN "live" JSONB;
ALTER TABLE "Post" ADD COLUMN "liveSlug" TEXT;
CREATE UNIQUE INDEX "Post_tenantId_liveSlug_key" ON "Post"("tenantId", "liveSlug");
-- live and liveSlug are set and cleared together.
ALTER TABLE "Post" ADD CONSTRAINT "Post_live_pair" CHECK (("live" IS NULL) = ("liveSlug" IS NULL));

-- Posts marked published before this change have no live copy; they go back to draft so
-- the owner publishes them through the new flow. FORCE RLS would hide the rows from this
-- UPDATE, so lift it for the statement only (same transaction).
BEGIN;
ALTER TABLE "Post" NO FORCE ROW LEVEL SECURITY;
UPDATE "Post" SET "status" = 'draft' WHERE "status" = 'published' AND "live" IS NULL;
ALTER TABLE "Post" FORCE ROW LEVEL SECURITY;
COMMIT;
