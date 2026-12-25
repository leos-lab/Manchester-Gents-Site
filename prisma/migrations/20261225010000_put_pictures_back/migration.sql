-- A reported gallery photo, profile photo or group picture can be put back, and
-- the ones still to be finished take turns.
-- Only adds, so the code from before this still works.
-- AlterTable
ALTER TABLE "HeldPhoto" ADD COLUMN     "pastRefs" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "triedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "wasAt" JSONB;

-- What an admin decided, and where putting one back has got to.
ALTER TABLE "HeldPhoto" ADD COLUMN "removedAt" TIMESTAMP(3), ADD COLUMN "returningAt" TIMESTAMP(3), ADD COLUMN "replacedAt" TIMESTAMP(3);

-- A member can report another picture of the same member or group.
ALTER TABLE "ContentReport" ADD COLUMN "againById" TEXT;
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_againById_fkey" FOREIGN KEY ("againById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
