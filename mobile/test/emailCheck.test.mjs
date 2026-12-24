// The email check at sign-up (src/lib/emailCheck.js), and how the API client
// passes on the website's 403 for it. Plain Node, with the loader hook of
// maintenance.test.mjs.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const hooks = `
export async function resolve(specifier, context, next) {
  if (specifier === '../config') return { url: 'data:text/javascript,export const API_URL = "https://mg.test";', shortCircuit: true };
  if (specifier === './filePart') return { url: 'data:text/javascript,export const filePart = (a) => a; export const uploadFile = (...a) => globalThis.uploadFile(...a);', shortCircuit: true };
  if (specifier === './appStats') return { url: 'data:text/javascript,export const appStatsHeader = () => null;', shortCircuit: true };
  if (specifier === './maintenance' || specifier === './emailCheck') specifier += '.js';
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);

const { changeEmailProblems, isEmail, isEmailUnverified, landingPath, needsEmailCheck } = await import('../src/lib/emailCheck.js');
const { ApiError, api, request, setAuthToken, setEmailUnverifiedHandler } = await import('../src/lib/api.js');

const REFUSAL = { error: 'Confirm your email address first: open the link we emailed you, then try again.', code: 'email_unverified' };
const calls = [];
let reply;
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), ...init });
  return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { 'Content-Type': 'application/json' } });
};
let told = 0;
setEmailUnverifiedHandler(() => {
  told += 1;
});
beforeEach(() => {
  calls.length = 0;
  told = 0;
  setAuthToken('token');
  reply = { status: 200, body: {} };
});

test('only a member the server says is unconfirmed is held back', () => {
  assert.equal(needsEmailCheck({ emailVerified: false }), true);
  // An older server, or a sign-in saved before the check: nothing changes.
  for (const user of [{ emailVerified: true }, {}, { emailVerified: null }, null, undefined]) assert.equal(needsEmailCheck(user), false);
});

test('where the app opens', () => {
  assert.equal(landingPath({ signedIn: false, user: null }), '/welcome');
  assert.equal(landingPath({ signedIn: true, user: { emailVerified: false } }), '/check-email');
  assert.equal(landingPath({ signedIn: true, user: { emailVerified: true } }), '/home');
  assert.equal(landingPath({ signedIn: true, user: {} }), '/home');
});

test('the 403 for an unconfirmed email reaches the app, with words to show', async () => {
  reply = { status: 403, body: REFUSAL };
  await assert.rejects(api.members(), (e) => e instanceof ApiError && isEmailUnverified(e) && e.message === REFUSAL.error);
  assert.equal(told, 1);
});

test('a refused push registration does the same, so confirming (which opens the app’s signed-in screens) registers again', async () => {
  reply = { status: 403, body: REFUSAL };
  await assert.rejects(api.registerPushToken('ExponentPushToken[x]', 'ios'), isEmailUnverified);
  assert.equal(told, 1);
});

test('any other refusal, or one for another token, doesn’t', async () => {
  reply = { status: 403, body: { error: 'Admins only.' } };
  await assert.rejects(request('/api/v1/admin/overview'), (e) => e.code === undefined && !isEmailUnverified(e));
  reply = { status: 403, body: REFUSAL };
  await assert.rejects(request('/api/v1/members', { token: 'someone-else' }));
  await assert.rejects(request('/api/v1/members', { token: null }));
  assert.equal(told, 0);
  assert.equal(isEmailUnverified({ status: 400, code: 'email_unverified' }), false);
  assert.equal(isEmailUnverified(null), false);
});

test('sending the link again and changing address go to the website’s routes', async () => {
  await api.resendConfirmation();
  await api.changeEmail('new@example.com', 'pass');
  assert.deepEqual(
    calls.map((c) => [c.method, c.url, c.headers.Authorization, c.body && JSON.parse(c.body)]),
    [
      ['POST', 'https://mg.test/api/email/resend', 'Bearer token', undefined],
      ['POST', 'https://mg.test/api/email/change', 'Bearer token', { email: 'new@example.com', password: 'pass' }]
    ]
  );
});

test('a change of address is checked before it’s sent', () => {
  const current = 'me@example.com';
  assert.deepEqual(changeEmailProblems({ email: ' New@Example.com ', password: 'x', current }), {});
  assert.deepEqual(changeEmailProblems({ email: 'ME@example.com', password: 'x', current }), { email: 'That’s already your email address.' });
  assert.deepEqual(changeEmailProblems({ email: 'nope', password: '', current }), { email: 'Enter a valid email address.', password: 'Enter your password.' });
  assert.equal(isEmail(' a.b+c@example.co.uk '), true);
  for (const bad of ['', 'a@b', 'a..b@example.com', '.a@example.com', 'a b@example.com', null]) assert.equal(isEmail(bad), false, String(bad));
});

test('a chat photo’s upload: its answer, and its errors, are read as any other request’s', async () => {
  const sent = [];
  let answer = { status: 200, body: '{"imageUrl":"pinstripe:1"}' };
  globalThis.uploadFile = async (url, asset, options) => {
    sent.push({ url, asset, ...options });
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const photo = { uri: 'file:///a.jpg' };
  assert.deepEqual(await api.uploadChatImage(photo, {}), { imageUrl: 'pinstripe:1' });
  assert.equal(sent[0].url, 'https://mg.test/api/v1/chat/images');
  assert.equal(sent[0].headers.Authorization, 'Bearer token');

  answer = { status: 400, body: '{"error":"Photos must be 10MB or smaller."}' };
  await assert.rejects(api.uploadChatImage(photo), (e) => e instanceof ApiError && e.status === 400 && /10MB/.test(e.message));
  answer = { status: 403, body: JSON.stringify(REFUSAL) };
  await assert.rejects(api.uploadChatImage(photo), isEmailUnverified);
  assert.equal(told, 1);
  answer = { status: 200, body: '<html>Sign in to the wifi</html>' };
  await assert.rejects(api.uploadChatImage(photo), ApiError);
  answer = new Error('offline');
  await assert.rejects(api.uploadChatImage(photo), (e) => e.status === 0, 'no connection: the queue tries it again by itself');
});

test('the confirm link: on into the app when signed in, else it says it’s confirmed', async () => {
  const { afterConfirming, confirmProblem } = await import('../src/lib/emailCheck.js');
  let looked = 0;
  const refreshMe = async () => { looked += 1; };
  assert.equal(await afterConfirming({ signedIn: true, refreshMe }), 'in');
  assert.equal(await afterConfirming({ signedIn: false, refreshMe }), 'stay');
  assert.equal(looked, 1);
  assert.equal(await afterConfirming({ signedIn: true, refreshMe: async () => { throw new Error('offline'); } }), 'stay');
  assert.deepEqual(confirmProblem({ message: 'Run out.', code: 'expired' }), { text: 'Run out.', retry: false });
  assert.deepEqual(confirmProblem({ message: 'No signal.' }), { text: 'No signal.', retry: true });
  // A server that's struggling can send a code too; that's still worth a retry.
  assert.equal(confirmProblem({ message: 'Busy.', code: 'rate_limited' }).retry, true);
});
