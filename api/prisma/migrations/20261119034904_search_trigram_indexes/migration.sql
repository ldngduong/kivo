-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateIndex
CREATE INDEX "Bookmark_title_idx" ON "Bookmark" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Bookmark_description_idx" ON "Bookmark" USING GIN ("description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Bookmark_url_idx" ON "Bookmark" USING GIN ("url" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Task_title_idx" ON "Task" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Task_description_idx" ON "Task" USING GIN ("description" gin_trgm_ops);
