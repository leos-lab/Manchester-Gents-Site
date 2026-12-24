-- When a member said they're under 18, which blocks their account.
-- A new, empty column only, so the code already live carries on as it is.
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "under18At" TIMESTAMP(3);
