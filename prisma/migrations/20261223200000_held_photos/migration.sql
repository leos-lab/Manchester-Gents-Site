-- CreateTable
CREATE TABLE "HeldPhoto" (
    "id" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "hiddenIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "roomId" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "senderId" TEXT,
    "senderName" TEXT NOT NULL,
    "senderEmail" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "caption" TEXT,
    "reporterId" TEXT,
    "reporterName" TEXT NOT NULL,
    "reason" TEXT,
    "heldAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" TIMESTAMP(3),
    "viewedAt" TIMESTAMP(3),
    "viewedById" TEXT,
    "lockedAt" TIMESTAMP(3),
    "reportedAt" TIMESTAMP(3),
    "reportedById" TEXT,
    "reference" TEXT,

    CONSTRAINT "HeldPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HeldPhoto_imageUrl_key" ON "HeldPhoto"("imageUrl");

-- CreateIndex
CREATE INDEX "HeldPhoto_senderId_idx" ON "HeldPhoto"("senderId");

-- CreateIndex
CREATE INDEX "HeldPhoto_lockedAt_idx" ON "HeldPhoto"("lockedAt");
