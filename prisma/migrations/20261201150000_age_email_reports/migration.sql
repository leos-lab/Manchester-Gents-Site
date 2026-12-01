-- CreateEnum
CREATE TYPE "ContentReportKind" AS ENUM ('MEMBER', 'PHOTO', 'ROOM');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "ageConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "emailNews" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "ContentReport" (
    "id" TEXT NOT NULL,
    "kind" "ContentReportKind" NOT NULL,
    "targetId" TEXT NOT NULL,
    "eventId" TEXT,
    "reporterId" TEXT NOT NULL,
    "reason" TEXT,
    "status" "ChatReportStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContentReport_status_idx" ON "ContentReport"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ContentReport_kind_targetId_reporterId_key" ON "ContentReport"("kind", "targetId", "reporterId");

-- CreateIndex
CREATE INDEX "EventSignup_userId_status_idx" ON "EventSignup"("userId", "status");

-- CreateIndex
CREATE INDEX "EventSignup_eventId_status_idx" ON "EventSignup"("eventId", "status");

-- AddForeignKey
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

