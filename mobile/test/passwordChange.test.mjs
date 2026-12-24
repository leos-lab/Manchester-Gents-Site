// Changing your password (src/lib/api.js): the server ends the old token before
// its reply has arrived, so a request refused in that gap mustn't sign the
// member out. Plain Node, with the loader hook of maintenance.test.mjs.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const hooks = `
export async function resolve(specifier, context, next) {
  if (specifier === '../config') return { url: 'data:text/javascript,export const API_URL = "https://mg.test";', shortCircuit: true };
  if (specifier === './filePart') return { url: 'data:text/javascript,export const filePart = (a) => a; export const uploadFile = null;', shortCircuit: true };
  if (specifier === './appStats') return { url: 'data:text/javascript,export const appStatsHeader = () => null;', shortCircuit: true };
  if (specifier === './maintenance' || specifier === './emailCheck') specifier += '.js';
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);

const { ApiError, api, getAuthToken, setAuthToken, setUnauthorizedHandler } = await import('../src/lib/api.js');

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const refused = () => json(401, { error: 'Not signed in.' });
const changed = () => json(200, { changed: true, token: 'new' });
const tick = () => new Promise((resolve) => setImmediate(resolve));

let signedOut = 0;
setUnauthorizedHandler(() => {
  signedOut += 1;
});

// The password change's reply is held until `reply` is called; everything else
// is refused at once.
let reply;
let fail;
globalThis.fetch = (url) =>
  String(url).endsWith('/api/profile/password')
    ? new Promise((resolve, reject) => {
        reply = resolve;
        fail = reject;
      })
    : Promise.resolve(refused());

beforeEach(() => {
  signedOut = 0;
  setAuthToken('old');
});

test('a request refused while the password is changing waits, and the new token keeps the member in', async () => {
  const change = api.changePassword('a', 'b');
  await assert.rejects(api.events(), (e) => e instanceof ApiError && e.status === 401);
  assert.equal(signedOut, 0);
  reply(changed());
  assert.equal((await change).token, 'new');
  // Held at once, before the screen has had the reply.
  assert.equal(getAuthToken(), 'new');
  await tick();
  assert.equal(signedOut, 0);
});

test('a change that fails: a request refused meanwhile still signs out', async () => {
  for (const end of [() => fail(new Error('offline')), () => reply(json(403, { error: 'Wrong password.' })), () => reply(json(200, { changed: true, token: null }))]) {
    signedOut = 0;
    const change = api.changePassword('a', 'b').catch(() => {});
    await assert.rejects(api.events());
    assert.equal(signedOut, 0);
    end();
    await change;
    await tick();
    assert.equal(signedOut, 1);
  }
});

test('the change itself refused signs out, without waiting for itself', async () => {
  const change = api.changePassword('a', 'b');
  reply(refused());
  await assert.rejects(change, (e) => e.status === 401);
  await tick();
  assert.equal(signedOut, 1);
});

test('a reply that never comes is only waited for so long', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const change = api.changePassword('a', 'b').catch(() => {});
  await assert.rejects(api.events());
  t.mock.timers.tick(14_999);
  await tick();
  assert.equal(signedOut, 0);
  t.mock.timers.tick(1);
  await tick();
  assert.equal(signedOut, 1);
  fail(new Error('gave up'));
  await change;
});

test('signed out while the password was changing: the reply doesn’t sign back in', async () => {
  const change = api.changePassword('a', 'b');
  setAuthToken(null);
  reply(changed());
  assert.equal((await change).token, null);
  assert.equal(getAuthToken(), null);
});

test('once the change is done, a refused request signs out at once', async () => {
  const change = api.changePassword('a', 'b');
  reply(changed());
  await change;
  await assert.rejects(api.events());
  assert.equal(signedOut, 1);
});
