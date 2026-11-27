-- AlterTable
ALTER TABLE "ChecklistItem" ADD COLUMN     "imageUrl" TEXT;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "imageUrl" TEXT;

-- AlterTable
ALTER TABLE "UserProviderSettings" ADD COLUMN     "r2AccessKeyIdEncrypted" TEXT,
ADD COLUMN     "r2AccountIdEncrypted" TEXT,
ADD COLUMN     "r2Bucket" TEXT,
ADD COLUMN     "r2PublicBaseUrl" TEXT,
ADD COLUMN     "r2SecretAccessKeyEncrypted" TEXT;
