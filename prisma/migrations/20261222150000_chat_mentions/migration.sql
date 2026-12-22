-- @mentions in a chat message: [{ userId, offset, length }], offsets in UTF-16
-- code units over "body". Null for a message without any. Additive: the chat
-- server runs with or without it (chat-server/src/store.js hasMentions).
ALTER TABLE "ChatMessage" ADD COLUMN     "mentions" JSONB;
