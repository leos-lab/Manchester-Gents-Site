-- A reported gallery photo, profile photo or group picture can be put back, and
-- the ones still to be finished take turns.
-- Only adds, so the code from before this still works.
-- AlterTable
ALTER TABLE "HeldPhoto" ADD COLUMN     "pastRefs" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "triedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "wasAt" JSONB;
