-- DropIndex
DROP INDEX "Workspace_ownerId_key";

-- AlterTable
ALTER TABLE "Reminder" ADD COLUMN     "isAutoDue" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "archivedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "UserProviderSettings" ADD COLUMN     "firecrawlApiKeyEncrypted" TEXT,
ADD COLUMN     "firecrawlApiUrl" TEXT,
ADD COLUMN     "notificationEmail" TEXT;

-- CreateIndex
CREATE INDEX "Reminder_workspaceId_targetType_targetId_status_idx" ON "Reminder"("workspaceId", "targetType", "targetId", "status");

-- CreateIndex
CREATE INDEX "Task_workspaceId_archivedAt_idx" ON "Task"("workspaceId", "archivedAt");

-- CreateIndex
CREATE INDEX "Workspace_ownerId_idx" ON "Workspace"("ownerId");
