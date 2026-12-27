-- Which community guidelines a member last agreed to, when, and when they said
-- "Not now" to being asked. "termsSignedAt" stays the first time they agreed.
-- New, empty columns only, so the code already live carries on as it is.
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "guidelinesAgreedAt" TIMESTAMP(3),
ADD COLUMN     "guidelinesLaterAt" TIMESTAMP(3),
ADD COLUMN     "guidelinesVersion" TEXT;
