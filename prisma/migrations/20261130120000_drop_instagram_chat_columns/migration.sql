-- Old Instagram group-chat columns, unused since chats moved in-app.
-- Deploy the code that no longer reads them BEFORE running this migration
-- (older builds still select these columns).
ALTER TABLE "Event" DROP COLUMN IF EXISTS "groupChatLink";
ALTER TABLE "Event" DROP COLUMN IF EXISTS "thread_id";
DROP INDEX IF EXISTS "EventSignup_chatValidationCode_key";
ALTER TABLE "EventSignup" DROP COLUMN IF EXISTS "groupChatAdded";
ALTER TABLE "EventSignup" DROP COLUMN IF EXISTS "chatValidationCode";
