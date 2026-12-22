// What a preview of a chat shows (src/screens/ChatPreview.js): its latest
// messages, read with `history` alone. Never `join` (the chat server takes a
// member in a chat as reading it, and holds back their pushes) and never
// `read` (previews don't send read receipts). Tested in Node
// (test/chatPreview.test.mjs).
const SHOWN = 15; // more than fills it

// The preview's size, for iOS and the screen in it alike. Left to itself, the
// screen is laid out as tall as its messages and iOS shows the top of it: the
// oldest ones (iOS 24). Half the window's height leaves room for the menu
// under it, so iOS never has to cut it shorter.
export const previewSize = (window) => ({ width: Math.min(420, window.width - 40), height: Math.min(480, Math.round(window.height / 2)) });

export async function previewMessages(client, roomId) {
  const { messages } = await client.request('history', { roomId });
  return messages.slice(-SHOWN);
}
