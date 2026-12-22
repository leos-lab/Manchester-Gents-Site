// Pressing and holding a chat in the list shows a preview of it. That must
// never mark it read or count as being in the chat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { previewMessages, previewSize } from '../src/lib/chatPreview.js';

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a preview only asks for messages: no join, no read', async () => {
  const asked = [];
  const forbidden = () => assert.fail('a preview only uses request');
  const client = {
    request: async (type, payload) => {
      asked.push([type, payload]);
      return { type: 'history', messages: Array.from({ length: 40 }, (_, i) => ({ id: `m${i}` })), hasOlder: true };
    },
    join: forbidden,
    markRead: forbidden,
    raw: forbidden
  };
  const shown = await previewMessages(client, 'r1');
  assert.deepEqual(asked, [['history', { roomId: 'r1' }]]);
  assert.equal(shown.at(-1).id, 'm39', 'the latest');
});

test('the chat route draws the preview screen, not the live chat, in a preview', () => {
  const route = source('app/chat/[roomId].js');
  assert.match(route, /useIsPreview\(\) \? <ChatPreview /);
  // Nothing in the preview's own screen talks to the chat server itself.
  const screen = source('src/screens/ChatPreview.js');
  assert.doesNotMatch(screen, /client\s*\??\.\s*(request|join|raw|send|leave)|setActiveRoom|<ChatRoom/);
});

test('iOS and the screen are given the same size, so the newest message is in sight', () => {
  assert.deepEqual(previewSize({ width: 402, height: 874 }), { width: 362, height: 437 });
  assert.deepEqual(previewSize({ width: 1024, height: 1366 }), { width: 420, height: 480 });
  assert.match(source('src/screens/ChatPreview.js'), /style=\{\[styles\.screen, size\]\}/);
  assert.match(source('app/(tabs)/chats/index.js'), /size=\{peek\}/);
});
