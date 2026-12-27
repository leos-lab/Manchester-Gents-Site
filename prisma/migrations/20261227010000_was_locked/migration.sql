-- The record of a photo locked by mistake is deleted after two years. This says
-- it was locked once. Only adds, so the code from before this still works.
-- AlterTable
ALTER TABLE "HeldPhoto" ADD COLUMN     "wasLocked" BOOLEAN NOT NULL DEFAULT false;
