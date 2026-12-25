-- Reported photos are held the same way everywhere: a gallery photo, profile
-- photo or group picture can be locked and kept as a chat photo is. Only adds
-- and loosens, so the code from before this still works.
-- CreateEnum
CREATE TYPE "HeldPhotoKind" AS ENUM ('CHAT', 'GALLERY', 'PROFILE', 'GROUP');

-- AlterTable
ALTER TABLE "ChatRoom" ADD COLUMN     "photoSetAt" TIMESTAMP(3),
ADD COLUMN     "photoSetById" TEXT;

-- AlterTable
ALTER TABLE "HeldPhoto" ADD COLUMN     "fingerprint" TEXT,
ADD COLUMN     "hiddenAt" TIMESTAMP(3),
ADD COLUMN     "keptRef" TEXT,
ADD COLUMN     "kind" "HeldPhotoKind" NOT NULL DEFAULT 'CHAT',
ADD COLUMN     "targetId" TEXT,
ALTER COLUMN "messageId" DROP NOT NULL,
ALTER COLUMN "roomId" DROP NOT NULL,
ALTER COLUMN "sentAt" DROP NOT NULL;

-- AlterTable
ALTER TABLE "ContentReport" ADD COLUMN     "heldPhotoId" TEXT;

-- CreateIndex
CREATE INDEX "HeldPhoto_kind_targetId_idx" ON "HeldPhoto"("kind", "targetId");

-- AddForeignKey
ALTER TABLE "ChatRoom" ADD CONSTRAINT "ChatRoom_photoSetById_fkey" FOREIGN KEY ("photoSetById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

