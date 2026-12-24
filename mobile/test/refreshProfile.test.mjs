// Refreshing the profile (src/lib/refreshProfile.js): a reply that arrives after
// the session has changed stores nothing, so it can't sign anyone back in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refreshProfile } from '../src/lib/refreshProfile.js';

// A request still in flight: `meanwhile` happens, then the reply arrives.
async function refresh({ held = 'old', meanwhile = () => held, reply = { me: { id: 'a' }, refreshedToken: 'fresh' } } = {}) {
  const stored = [];
  let token = held;
  const me = await refreshProfile({
    fetchMe: async () => {
      token = meanwhile();
      return reply;
    },
    heldToken: () => token,
    replaceToken: async (value) => stored.push(['token', value]),
    keepUser: async (value) => stored.push(['user', value])
  });
  return { me, stored };
}

test('the same session: the new token and the profile are stored', async () => {
  const { me, stored } = await refresh();
  assert.deepEqual(stored, [
    ['token', 'fresh'],
    ['user', { id: 'a' }]
  ]);
  assert.deepEqual(me, { id: 'a' });
});

test('no new token: only the profile', async () => {
  const { stored } = await refresh({ reply: { me: { id: 'a' } } });
  assert.deepEqual(stored, [['user', { id: 'a' }]]);
});

test('signed out while it was in flight: nothing is stored', async () => {
  const { stored } = await refresh({ meanwhile: () => null });
  assert.deepEqual(stored, []);
});

test('password changed, or someone else signed in, while it was in flight: nothing is stored', async () => {
  const { me, stored } = await refresh({ meanwhile: () => 'another' });
  assert.deepEqual(stored, []);
  // The caller still gets what was asked for.
  assert.deepEqual(me, { id: 'a' });
});

test('asked with no session (signing out): nothing is stored', async () => {
  const { stored } = await refresh({ held: null });
  assert.deepEqual(stored, []);
});
