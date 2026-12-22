-- The door list: tick members off as they arrive.
ALTER TABLE "EventSignup" ADD COLUMN IF NOT EXISTS "checkedInAt" TIMESTAMP(3);
ALTER TABLE "EventSignup" ADD COLUMN IF NOT EXISTS "checkedInById" TEXT;
