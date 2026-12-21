// The website's browser glue for notifications (lib/webPushClient.js), with
// a fake navigator and fetch: subscribing and saving, the re-save on each
// signed-in load, key changes, and the best-effort clean-up on sign-out.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { forgetSubscription, subscribeAndSave, syncSubscription } from '../lib/webPushClient.js';

const KEY_BYTES = Uint8Array.from({ length: 65 }, (_, i) => (i * 11 + 4) & 255);
const KEY = Buffer.from(KEY_BYTES).toString('base64url');
const OLD_KEY_BYTES = Uint8Array.from({ length: 65 }, (_, i) => (i * 13 + 1) & 255);

let calls;
let saved;
const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const realFetch = globalThis.fetch;

function fakeSubscription(endpoint, keyBytes = KEY_BYTES) {
  return {
    endpoint,
    options: { applicationServerKey: keyBytes ? keyBytes.buffer.slice(0) : null },
    toJSON() {
      return { endpoint, expirationTime: null, keys: { p256dh: 'p', auth: 'a' } };
    },
    async unsubscribe() {
      calls.push(['unsubscribe', endpoint]);
      return true;
    }
  };
}

function install({ existing = null, permission = 'granted', publicKey = KEY, fetchImpl, noWorker = false } = {}) {
  let current = existing;
  const registration = {
    pushManager: {
      async getSubscription() {
        return current;
      },
      async subscribe(options) {
        calls.push(['subscribe', Buffer.from(options.applicationServerKey).toString('base64url'), options.userVisibleOnly]);
        current = fakeSubscription('https://fcm.googleapis.com/fcm/send/new');
        return current;
      }
    }
  };
  const serviceWorker = {
    async register(url, options) {
      calls.push(['register', url, options.scope, options.updateViaCache]);
      return registration;
    },
    async getRegistration() {
      return registration;
    },
    ready: Promise.resolve(registration)
  };
  Object.defineProperty(globalThis, 'navigator', { value: noWorker ? {} : { serviceWorker }, configurable: true });
  globalThis.window = { PushManager: function PushManager() {}, Notification: { permission } };
  globalThis.Notification = { permission };
  globalThis.fetch =
    fetchImpl ||
    (async (url, init = {}) => {
      const method = init.method || 'GET';
      calls.push(['fetch', method, url]);
      if (method === 'GET') return new Response(JSON.stringify({ publicKey }), { status: 200 });
      if (method === 'POST') saved.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
}

beforeEach(() => {
  calls = [];
  saved = [];
});

afterEach(() => {
  if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
  else delete globalThis.navigator;
  delete globalThis.window;
  delete globalThis.Notification;
  globalThis.fetch = realFetch;
});

test('subscribeAndSave: subscribes with the key and saves the subscription', async () => {
  install();
  await subscribeAndSave(KEY);
  assert.deepEqual(
    calls.filter(([what]) => what === 'subscribe'),
    [['subscribe', KEY, true]]
  );
  assert.deepEqual(saved, [{ endpoint: 'https://fcm.googleapis.com/fcm/send/new', expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }]);
});

test('subscribeAndSave: a subscription made with an older key is replaced', async () => {
  install({ existing: fakeSubscription('https://fcm.googleapis.com/fcm/send/old', OLD_KEY_BYTES) });
  await subscribeAndSave(KEY);
  const order = calls.filter(([what]) => what !== 'register' && what !== 'fetch').map(([what, x]) => `${what} ${x}`);
  assert.deepEqual(order, ['unsubscribe https://fcm.googleapis.com/fcm/send/old', `subscribe ${KEY}`]);
  assert.equal(saved[0].endpoint, 'https://fcm.googleapis.com/fcm/send/new');
});

test('subscribeAndSave: a save the server refuses is an error, for the banner to show', async () => {
  install({
    fetchImpl: async (url, init = {}) =>
      init.method === 'POST' ? new Response(JSON.stringify({ error: 'Not signed in.' }), { status: 401 }) : new Response('{}', { status: 200 })
  });
  await assert.rejects(subscribeAndSave(KEY));
});

test('syncSubscription: with permission, the existing subscription is saved again (no new one)', async () => {
  install({ existing: fakeSubscription('https://fcm.googleapis.com/fcm/send/kept') });
  await syncSubscription();
  assert.deepEqual(
    calls.filter(([what]) => what === 'subscribe' || what === 'unsubscribe'),
    []
  );
  assert.deepEqual(
    saved.map((s) => s.endpoint),
    ['https://fcm.googleapis.com/fcm/send/kept']
  );
});

test('syncSubscription: with permission but no subscription (a password change removed it), subscribes again', async () => {
  install();
  await syncSubscription();
  assert.equal(calls.filter(([what]) => what === 'subscribe').length, 1);
  assert.equal(saved.length, 1);
});

test('syncSubscription: nothing without permission, or while web push is off', async () => {
  install({ permission: 'default' });
  await syncSubscription();
  assert.deepEqual(calls, []);

  calls = [];
  install({ publicKey: null, existing: fakeSubscription('https://fcm.googleapis.com/fcm/send/kept') });
  await syncSubscription();
  assert.deepEqual(
    calls.map(([what, method]) => `${what} ${method}`),
    ['fetch GET']
  );
  assert.deepEqual(saved, []);
});

test('forgetSubscription: deletes the subscription on the server, then in the browser', async () => {
  install({ existing: fakeSubscription('https://fcm.googleapis.com/fcm/send/mine') });
  const deletes = [];
  const base = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === 'DELETE') deletes.push([url, JSON.parse(init.body)]);
    return base(url, init);
  };
  await forgetSubscription();
  assert.deepEqual(deletes, [['/api/v1/web-push', { endpoint: 'https://fcm.googleapis.com/fcm/send/mine' }]]);
  const order = calls.filter(([what, x]) => what === 'unsubscribe' || x === 'DELETE').map(([what]) => what);
  assert.deepEqual(order, ['fetch', 'unsubscribe']);
});

test('forgetSubscription: never holds up sign-out, and never fails it', async () => {
  // The server doesn't answer: the request is given up, and the browser still unsubscribes.
  install({ existing: fakeSubscription('https://fcm.googleapis.com/fcm/send/mine'), fetchImpl: (url, init) => new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))) });
  const started = Date.now();
  await forgetSubscription({ requestMs: 50, totalMs: 200 });
  assert.ok(Date.now() - started < 1000);
  assert.deepEqual(
    calls.filter(([what]) => what === 'unsubscribe'),
    [['unsubscribe', 'https://fcm.googleapis.com/fcm/send/mine']]
  );

  // Nothing at all answers: it gives up as a whole.
  calls = [];
  install({ existing: fakeSubscription('https://x'), fetchImpl: () => new Promise(() => {}) });
  const hung = Date.now();
  await forgetSubscription({ requestMs: 10_000, totalMs: 50 });
  assert.ok(Date.now() - hung < 1000);

  // A browser without service workers, or a throw anywhere: nothing to do.
  install({ noWorker: true });
  await forgetSubscription();
  install({ fetchImpl: async () => {
    throw new Error('offline');
  }, existing: fakeSubscription('https://x') });
  await forgetSubscription();
});
