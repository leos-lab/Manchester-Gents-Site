-- News emails are off until a member says yes. It was on by default and nobody
-- was asked, so everyone starts again from off; the welcome story asks them.
ALTER TABLE "User" ALTER COLUMN "emailNews" SET DEFAULT false;
UPDATE "User" SET "emailNews" = false WHERE "emailNews";
