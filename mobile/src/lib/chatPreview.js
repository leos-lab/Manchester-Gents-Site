// What a preview of a chat shows (src/screens/ChatPreview.js): its latest
// messages, read with `history` alone. Never `join` (the chat server takes a
// member in a chat as reading it, and holds back their pushes) and never
// `read` (previews don't send read receipts). Tested in Node
// (test/chatPreview.test.mjs).
const SHOWN = 15; // more than fills it

export async function previewMessages(client, roomId) {
  const { messages } = await client.request('history', { roomId });
  return messages.slice(-SHOWN);
}
