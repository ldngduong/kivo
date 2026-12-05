-- CreateEnum
CREATE TYPE "InboxSource" AS ENUM ('WEB', 'CLIPPER', 'API');

-- CreateEnum
CREATE TYPE "InboxConvertTarget" AS ENUM ('TASK', 'BOOKMARK', 'NOTE');

-- CreateEnum
CREATE TYPE "EmbeddingEntityType" AS ENUM ('TASK', 'BOOKMARK', 'NOTE');

-- AlterTable
ALTER TABLE "BoardColumn" ADD COLUMN     "isDoneColumn" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Bookmark" ADD COLUMN     "aiSummary" TEXT,
ADD COLUMN     "isFavorite" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isRead" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Reminder" ADD COLUMN     "parentReminderId" UUID,
ADD COLUMN     "recurrenceEndAt" TIMESTAMP(3),
ADD COLUMN     "recurrenceRule" TEXT;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "recurrenceAnchor" TEXT,
ADD COLUMN     "recurrenceRule" TEXT,
ADD COLUMN     "startAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "calendarFeedTokenHash" TEXT,
ADD COLUMN     "preferredLocale" TEXT NOT NULL DEFAULT 'vi';

-- AlterTable
ALTER TABLE "UserProviderSettings" ADD COLUMN     "aiApiKeyEncrypted" TEXT,
ADD COLUMN     "aiBaseUrl" TEXT,
ADD COLUMN     "aiEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "aiModel" TEXT,
ADD COLUMN     "aiProvider" TEXT,
ADD COLUMN     "backupEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "backupKeepLast" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN     "lastBackupAt" TIMESTAMP(3),
ADD COLUMN     "lastBackupError" TEXT,
ADD COLUMN     "lastBackupKey" TEXT;

-- CreateTable
CREATE TABLE "BookmarkSnapshot" (
    "bookmarkId" UUID NOT NULL,
    "markdownContent" TEXT,
    "contentText" TEXT,
    "wordCount" INTEGER,
    "readingMinutes" INTEGER,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookmarkSnapshot_pkey" PRIMARY KEY ("bookmarkId")
);

-- CreateTable
CREATE TABLE "Note" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL DEFAULT '',
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Note_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoteTag" (
    "noteId" UUID NOT NULL,
    "tagId" UUID NOT NULL,

    CONSTRAINT "NoteTag_pkey" PRIMARY KEY ("noteId","tagId")
);

-- CreateTable
CREATE TABLE "TaskNote" (
    "taskId" UUID NOT NULL,
    "noteId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskNote_pkey" PRIMARY KEY ("taskId","noteId")
);

-- CreateTable
CREATE TABLE "NoteBookmark" (
    "noteId" UUID NOT NULL,
    "bookmarkId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NoteBookmark_pkey" PRIMARY KEY ("noteId","bookmarkId")
);

-- CreateTable
CREATE TABLE "InboxItem" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "url" TEXT,
    "source" "InboxSource" NOT NULL DEFAULT 'WEB',
    "processedAt" TIMESTAMP(3),
    "convertedType" "InboxConvertTarget",
    "convertedId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InboxItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "taskId" UUID,
    "noteId" UUID,
    "r2Key" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonalAccessToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "tokenPrefix" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "scopes" TEXT[],
    "defaultWorkspaceId" UUID,
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonalAccessToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Embedding" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "entityType" "EmbeddingEntityType" NOT NULL,
    "entityId" UUID NOT NULL,
    "model" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "vector" DOUBLE PRECISION[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Embedding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Note_workspaceId_isPinned_updatedAt_idx" ON "Note"("workspaceId", "isPinned", "updatedAt");

-- CreateIndex
CREATE INDEX "Note_workspaceId_archivedAt_idx" ON "Note"("workspaceId", "archivedAt");

-- CreateIndex
CREATE INDEX "Note_title_idx" ON "Note" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Note_content_idx" ON "Note" USING GIN ("content" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "NoteTag_tagId_idx" ON "NoteTag"("tagId");

-- CreateIndex
CREATE INDEX "TaskNote_noteId_idx" ON "TaskNote"("noteId");

-- CreateIndex
CREATE INDEX "NoteBookmark_bookmarkId_idx" ON "NoteBookmark"("bookmarkId");

-- CreateIndex
CREATE INDEX "InboxItem_workspaceId_processedAt_createdAt_idx" ON "InboxItem"("workspaceId", "processedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Attachment_r2Key_key" ON "Attachment"("r2Key");

-- CreateIndex
CREATE INDEX "Attachment_workspaceId_taskId_idx" ON "Attachment"("workspaceId", "taskId");

-- CreateIndex
CREATE INDEX "Attachment_workspaceId_noteId_idx" ON "Attachment"("workspaceId", "noteId");

-- CreateIndex
CREATE INDEX "Attachment_ownerId_idx" ON "Attachment"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalAccessToken_tokenHash_key" ON "PersonalAccessToken"("tokenHash");

-- CreateIndex
CREATE INDEX "PersonalAccessToken_userId_revokedAt_idx" ON "PersonalAccessToken"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "Embedding_workspaceId_entityType_idx" ON "Embedding"("workspaceId", "entityType");

-- CreateIndex
CREATE UNIQUE INDEX "Embedding_entityType_entityId_key" ON "Embedding"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "Bookmark_workspaceId_isRead_idx" ON "Bookmark"("workspaceId", "isRead");

-- CreateIndex
CREATE INDEX "Bookmark_workspaceId_isFavorite_idx" ON "Bookmark"("workspaceId", "isFavorite");

-- CreateIndex
CREATE UNIQUE INDEX "Reminder_parentReminderId_scheduledAt_key" ON "Reminder"("parentReminderId", "scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_calendarFeedTokenHash_key" ON "User"("calendarFeedTokenHash");

-- AddForeignKey
ALTER TABLE "BookmarkSnapshot" ADD CONSTRAINT "BookmarkSnapshot_bookmarkId_fkey" FOREIGN KEY ("bookmarkId") REFERENCES "Bookmark"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Note" ADD CONSTRAINT "Note_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteTag" ADD CONSTRAINT "NoteTag_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteTag" ADD CONSTRAINT "NoteTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskNote" ADD CONSTRAINT "TaskNote_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskNote" ADD CONSTRAINT "TaskNote_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteBookmark" ADD CONSTRAINT "NoteBookmark_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoteBookmark" ADD CONSTRAINT "NoteBookmark_bookmarkId_fkey" FOREIGN KEY ("bookmarkId") REFERENCES "Bookmark"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxItem" ADD CONSTRAINT "InboxItem_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalAccessToken" ADD CONSTRAINT "PersonalAccessToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Embedding" ADD CONSTRAINT "Embedding_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Full-text search GIN index for BookmarkSnapshot contentText
CREATE INDEX "BookmarkSnapshot_content_fts_idx" ON "BookmarkSnapshot" USING GIN (to_tsvector('simple', coalesce("contentText", '')));

-- Backfill isDoneColumn for existing Done columns
UPDATE "BoardColumn" SET "isDoneColumn" = true WHERE lower(name) IN ('done', 'hoàn thành');
