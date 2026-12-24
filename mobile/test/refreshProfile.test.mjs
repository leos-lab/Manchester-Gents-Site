// Refreshing the profile (src/lib/refreshProfile.js): a reply that arrives after
// the session has changed can't sign anyone back in, and only the signed-in
// member's own profile is kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refreshProfile } from '../src/lib/refreshProfile.js';

const FRESH = { me: { id: 'a' }, refreshedToken: 'fresh' };

// A request still in flight: `meanwhile` changes the session, then the reply
// arrives.
async function refresh({ session = { token: 'old' }, meanwhile = {}, reply = FRESH, whileStoring = {} } = {}) {
  const stored = [];
  const now = { userId: 'a', signingOut: false, ...session };
  const me = await refreshProfile({
    fetchMe: async () => {
      Object.assign(now, meanwhile);
      return reply;
    },
    getToken: () => now.token,
    isSigningOut: () => now.signingOut,
    userId: () => now.userId,
    replaceToken: async (value) => {
      stored.push(['token', value]);
      Object.assign(now, whileStoring);
    },
    keepUser: async (value) => stored.push(['user', value])
  });
  return { me, stored };
}

const PROFILE_ONLY = [['user', { id: 'a' }]];

test('the same session: the new token and the profile are stored', async () => {
  const { me, stored } = await refresh();
  assert.deepEqual(stored, [['token', 'fresh'], ...PROFILE_ONLY]);
  assert.deepEqual(me, { id: 'a' });
});

test('no new token: only the profile', async () => {
  const { stored } = await refresh({ reply: { me: { id: 'a' } } });
  assert.deepEqual(stored, PROFILE_ONLY);
});

test('signed out while it was in flight: nothing is stored', async () => {
  const { stored } = await refresh({ meanwhile: { token: null, userId: null } });
  assert.deepEqual(stored, []);
});

test('a sign-out under way, the token still held: nothing is stored', async () => {
  const { stored } = await refresh({ meanwhile: { signingOut: true } });
  assert.deepEqual(stored, []);
});

test('the token changed for the same member (another refresh, or a new password): the profile, never the token', async () => {
  const { stored } = await refresh({ meanwhile: { token: 'another' } });
  assert.deepEqual(stored, PROFILE_ONLY);
});

test('someone else signed in while it was in flight: nothing is stored', async () => {
  const { me, stored } = await refresh({ meanwhile: { token: 'another', userId: 'b' } });
  assert.deepEqual(stored, []);
  // The caller still gets what was asked for.
  assert.deepEqual(me, { id: 'a' });
});

test('signed out while the new token was being saved: the profile isn’t kept', async () => {
  const { stored } = await refresh({ whileStoring: { signingOut: true } });
  assert.deepEqual(stored, [['token', 'fresh']]);
});

test('no session: nothing is stored', async () => {
  const { stored } = await refresh({ session: { token: null, userId: null } });
  assert.deepEqual(stored, []);
});
