// Message info's one request (lib/chatMessageInfo.js), with a stand-in client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMessageInfo } from '../lib/chatMessageInfo.js';

const REACTIONS = [{ user: { id: 'sam', name: 'Sam' }, emoji: '🥃' }];
const fail = (code) => Object.assign(new Error('No.'), { code });

function client({ infoError = null } = {}) {
  const asked = [];
  return {
    asked,
    async messageInfo(id) {
      asked.push(['message_info', id]);
      if (infoError) throw fail(infoError);
      return { messageId: id, readBy: [], notYet: [], reactions: REACTIONS };
    },
    async reactions(id) {
      asked.push(['reactions', id]);
      return REACTIONS;
    }
  };
}

test('your own message: one message_info request', async () => {
  const c = client();
  assert.deepEqual(await loadMessageInfo(c, 'm1', true), { messageId: 'm1', readBy: [], notYet: [], reactions: REACTIONS });
  assert.deepEqual(c.asked, [['message_info', 'm1']]);
});

test('someone else’s message: the reactions only', async () => {
  const c = client();
  assert.deepEqual(await loadMessageInfo(c, 'm1', false), { messageId: 'm1', readBy: null, notYet: null, reactions: REACTIONS });
  assert.deepEqual(c.asked, [['reactions', 'm1']]);
});

test('not yours after all, or an older chat server that doesn’t know message_info: the reactions', async () => {
  for (const code of ['forbidden', 'unknown_type']) {
    const c = client({ infoError: code });
    assert.deepEqual(await loadMessageInfo(c, 'm1', true), { messageId: 'm1', readBy: null, notYet: null, reactions: REACTIONS }, code);
  }
});

test('anything else is an error to show', async () => {
  for (const code of ['not_found', 'rate_limited', 'timeout']) {
    await assert.rejects(loadMessageInfo(client({ infoError: code }), 'm1', true), (e) => e.code === code);
  }
});
