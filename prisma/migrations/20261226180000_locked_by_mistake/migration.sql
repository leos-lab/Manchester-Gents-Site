-- A photo that was locked by mistake can be put back, and that's kept on record.
-- Only adds, so the code from before this still works.
-- AlterTable
ALTER TABLE "HeldPhoto" ADD COLUMN     "saidSexual" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stoppedAt" TIMESTAMP(3),
ADD COLUMN     "unchecked" BOOLEAN NOT NULL DEFAULT false;

-- CreateEnum
CREATE TYPE "UndoneBecause" AS ENUM ('PERSON', 'REPORTER');

-- CreateTable
CREATE TABLE "UndoneLock" (
    "id" TEXT NOT NULL,
    "heldPhotoId" TEXT NOT NULL,
    "kind" "HeldPhotoKind" NOT NULL,
    "place" TEXT NOT NULL,
    "senderId" TEXT,
    "senderName" TEXT NOT NULL,
    "lockedAt" TIMESTAMP(3) NOT NULL,
    "stoppedAt" TIMESTAMP(3),
    "reason" TEXT,
    "reporterId" TEXT,
    "reporterName" TEXT NOT NULL,
    "undoneAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "undoneById" TEXT NOT NULL,
    "undoneByName" TEXT NOT NULL,
    "because" "UndoneBecause" NOT NULL,
    "told" TEXT NOT NULL,
    "putBack" BOOLEAN NOT NULL,
    "reports" JSONB NOT NULL,

    CONSTRAINT "UndoneLock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UndoneLock_heldPhotoId_idx" ON "UndoneLock"("heldPhotoId");

-- CreateIndex
CREATE INDEX "UndoneLock_undoneAt_idx" ON "UndoneLock"("undoneAt");

-- Fills in the new column for the photos that are there already.
UPDATE "HeldPhoto" h SET "saidSexual" = true
 WHERE EXISTS (
   SELECT 1 FROM "ChatReport" r JOIN "ChatMessage" m ON m."id" = r."messageId"
    WHERE strpos(r."reason", 'Sexual or explicit content') > 0
      AND (m."imageUrl" = h."imageUrl" OR m."imageUrl" = h."keptRef" OR m."imageUrl" = ANY(h."pastRefs"))
 );
