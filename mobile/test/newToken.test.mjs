// A new token for the session (src/lib/newToken.js), after a password change or
// a refresh: it never outlives a sign-out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newerToken, replaceSessionToken } from '../src/lib/newToken.js';

// Shaped like the website's app tokens, with only the claims that matter here.
const jwt = (claims) => `head.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;

// The session, and what's in the keychain. `meanwhile` changes the session while
// the save is being written.
async function replace({ token = 'new', session = {}, meanwhile = {}, save } = {}) {
  const now = { token: 'old', signingOut: false, ...session };
  const did = [];
  const stored = await replaceSessionToken(token, {
    getToken: () => now.token,
    isSigningOut: () => now.signingOut,
    hold: (value) => {
      now.token = value;
      did.push(['hold', value]);
    },
    save: async (value) => {
      Object.assign(now, meanwhile);
      did.push(['save', value]);
      await save?.();
    },
    clear: async () => did.push(['clear'])
  });
  return { stored, did };
}

const KEPT = [
  ['hold', 'new'],
  ['save', 'new']
];

test('a signed-in member’s new token is held and saved', async () => {
  assert.deepEqual(await replace(), { stored: true, did: KEPT });
});

test('no token, no session, or a sign-out under way: nothing happens', async () => {
  for (const given of [{ token: null }, { session: { token: null } }, { session: { signingOut: true } }]) {
    assert.deepEqual(await replace(given), { stored: false, did: [] });
  }
});

test('a save that loses to a sign-out is cleared', async () => {
  for (const meanwhile of [{ signingOut: true }, { token: null }]) {
    assert.deepEqual(await replace({ meanwhile }), { stored: false, did: [...KEPT, ['clear']] });
  }
});

test('a save that fails leaves the member signed in for now', async () => {
  const save = async () => {
    throw new Error('full');
  };
  assert.deepEqual(await replace({ save }), { stored: true, did: KEPT });
});

test('of two tokens, the one for the later password', () => {
  const [one, two] = [jwt({ sub: 'a', uv: 1 }), jwt({ sub: 'a', uv: 2 })];
  assert.equal(newerToken(two, one), two);
  assert.equal(newerToken(one, two), two);
  // The same version, or one that can't be read: the one that has just arrived.
  const again = jwt({ sub: 'a', uv: 2, iat: 9 });
  assert.equal(newerToken(two, again), again);
  for (const unread of ['old', 'a.!!!.c', jwt({ sub: 'a' }), jwt(null), '']) {
    assert.equal(newerToken(two, unread || 'x'), unread || 'x', unread);
    assert.equal(newerToken(unread, one), one, unread);
  }
  assert.equal(newerToken(null, one), one);
});

test('an older token never replaces the one held, nor gets into the keychain', async () => {
  const [one, two] = [jwt({ uv: 1 }), jwt({ uv: 2 })];
  const { stored, did } = await replace({ token: one, session: { token: two } });
  assert.equal(stored, true);
  assert.deepEqual(did, [
    ['hold', two],
    ['save', two]
  ]);
});
