-- Email change confirmation tokens for platform users and customers (AUTH.md).

-- AlterEnum
ALTER TYPE "UserTokenType" ADD VALUE 'email_change';

-- AlterEnum
ALTER TYPE "CustomerTokenType" ADD VALUE 'email_change';

-- AlterTable
ALTER TABLE "UserToken" ADD COLUMN     "newEmail" TEXT;

-- AlterTable
ALTER TABLE "CustomerToken" ADD COLUMN     "newEmail" TEXT;

