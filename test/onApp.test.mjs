// Who can be messaged: members who have come in to the new app or website
// (lib/onApp.js). The chat server enforces it (chat-server/test/onApp.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ON_APP_WHERE, isOnApp, notOnAppLine } from '../lib/onApp.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the welcome story or a chat they’ve read, never a placeholder, nor anyone who’s blocked', async () => {
  assert.deepEqual(ON_APP_WHERE, {
    isPlaceholder: false,
    under18At: null,
    OR: [{ whatsNewSeenAt: { not: null } }, { chatRooms: { some: { lastReadAt: { not: null } } } }]
  });
  const asked = [];
  const db = (found) => ({ user: { findFirst: async (q) => (asked.push(q.where), found) } });
  assert.equal(await isOnApp(db({ id: 'a' }), 'a'), true);
  assert.equal(await isOnApp(db(null), 'b'), false);
  assert.deepEqual(asked[1], { id: 'b', ...ON_APP_WHERE });
  assert.equal(notOnAppLine('Sam'), 'Sam isn’t on the new app or website yet, so you can’t message them.');
});

test('the chat server has the same rule', () => {
  const rule = read('chat-server/src/store.js').match(/const ON_APP = `([\s\S]*?)`;/)[1];
  for (const part of ['"isPlaceholder"', 'NOT_BLOCKED', 'whatsNewSeenAt', '"lastReadAt" IS NOT NULL']) assert.ok(rule.includes(part), part);
});

test('every people picker asks only for members on the app', () => {
  const pickers = { 'components/chat/GroupPanels.js': 2, 'mobile/src/lib/api.js': 1 };
  for (const [file, count] of Object.entries(pickers)) {
    assert.equal(read(file).match(/\/api\/v1\/members\?for=chat&q=/g)?.length, count, file);
    assert.doesNotMatch(read(file), /\/api\/v1\/members\?q=/, file);
  }
  assert.match(read('app/api/v1/members/route.js'), /get\('for'\) === 'chat'\) and\.push\(ON_APP_WHERE\)/);
});
