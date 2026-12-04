-- Comments under videos, with one level of replies, and a switch for the uploader to close a video to
-- new comments. Comments go with their video, and replies with their comment.
-- AlterTable
ALTER TABLE "Video" ADD COLUMN     "commentsOn" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "VideoComment" (
    "id" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "parentId" TEXT,
    "body" TEXT NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'VISIBLE',
    "pinnedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VideoComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VideoComment_videoId_parentId_createdAt_idx" ON "VideoComment"("videoId", "parentId", "createdAt");

-- CreateIndex
CREATE INDEX "VideoComment_parentId_createdAt_idx" ON "VideoComment"("parentId", "createdAt");

-- CreateIndex
CREATE INDEX "VideoComment_authorId_createdAt_idx" ON "VideoComment"("authorId", "createdAt");

-- AddForeignKey
ALTER TABLE "VideoComment" ADD CONSTRAINT "VideoComment_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoComment" ADD CONSTRAINT "VideoComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoComment" ADD CONSTRAINT "VideoComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "VideoComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

