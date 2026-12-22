// Browser notifications on the website: the browser side (service worker,
// subscription, the website's /api/v1/web-push). Used by
// components/ServiceWorker.js (register, and re-save on each signed-in
// load), components/chat/NotificationsBanner.js (turn on) and
// lib/signOut.js (clean up). Tested in test/webPushClient.test.mjs.
import { OWNER_KEY, keyBytes, keyChanged, subscriptionAction } from './webNotify.js';

const ENDPOINT = '/api/v1/web-push';
// How long subscribing waits for the service worker to be ready.
const READY_MS = 10_000;

export function workerSupported() {
  return typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker);
}

export function pushSupported() {
  return workerSupported() && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
}

// Always fetched fresh (updateViaCache), so a fix reaches everyone.
export function registerWorker() {
  return navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
}

function within(ms, promise, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Who this browser's notifications are for (OWNER_KEY), or null.
function storage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // storage blocked
  }
}

// Null when none is kept, undefined when storage is blocked (then whose the
// subscription is can't be known, and it's left alone).
export function notifyOwner() {
  const store = storage();
  if (!store) return undefined;
  try {
    return store.getItem(OWNER_KEY) || null;
  } catch {
    return undefined;
  }
}

function setOwner(userId) {
  try {
    if (userId) storage()?.setItem(OWNER_KEY, userId);
    else storage()?.removeItem(OWNER_KEY);
  } catch {
    // Not remembered: the next load offers the banner again.
  }
}

async function currentSubscription() {
  if (!workerSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager?.getSubscription()) || null;
}

// Removes a subscription from the server (DELETE needs no sign-in: knowing
// the endpoint is the proof), then from the browser. The request gives up
// after requestMs; a failed one is left to the push service, which tells the
// chat server the subscription is gone on its next send.
async function dropSubscription(subscription, { requestMs = 1500 } = {}) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), requestMs);
  try {
    await fetch(ENDPOINT, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
      signal: controller?.signal,
      keepalive: true
    });
  } catch {
    // See above.
  } finally {
    clearTimeout(timer);
  }
  await subscription.unsubscribe().catch(() => {});
}

// The VAPID public key, or null while web push is off.
export async function getPublicKey() {
  const res = await fetch(ENDPOINT, { cache: 'no-store' });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return typeof data?.publicKey === 'string' && data.publicKey ? data.publicKey : null;
}

async function save(subscription) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(subscription.toJSON())
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || 'Couldn’t save the subscription.');
  }
}

// This browser's subscription for `publicKey` (a new one if there's none,
// or if it was made with an older key: that one is removed from the server
// first), saved to the member. Saving the same one again is harmless.
// `owner`: the member it's for, remembered (OWNER_KEY) once saved. Throws if
// any step fails.
export async function subscribeAndSave(publicKey, { owner } = {}) {
  await registerWorker();
  const registration = await within(READY_MS, navigator.serviceWorker.ready, 'The service worker isn’t ready.');
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && keyChanged(subscription.options?.applicationServerKey, publicKey)) {
    await dropSubscription(subscription);
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  }
  await save(subscription);
  if (owner) setOwner(owner);
  return subscription;
}

// Each signed-in load, when notifications are allowed (subscriptionAction in
// lib/webNotify.js): this member's own subscription is saved again, or made
// again if it's gone (a password change removes them all on the server; a
// browser can drop one too). One that isn't theirs (another member signed in
// on this browser before, or one from before owners were kept) is removed,
// and the chat's banner offers this member their own.
export async function syncSubscription({ userId } = {}) {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const owner = notifyOwner();
  const subscription = owner === userId ? null : await currentSubscription();
  const action = subscriptionAction({ status: 'authenticated', userId, owner, permission: Notification.permission, hasSubscription: Boolean(subscription) });
  if (action === 'release') {
    await dropSubscription(subscription);
    setOwner(null);
    return;
  }
  if (action !== 'resave') return;
  const publicKey = await getPublicKey();
  if (!publicKey) return;
  await subscribeAndSave(publicKey, { owner: userId });
}

// A signed-out load: a subscription left behind (the session ended without
// signing out here) is removed, and who it was for forgotten. Never throws.
export async function forgetSignedOut() {
  try {
    const subscription = await currentSubscription();
    const action = subscriptionAction({ status: 'unauthenticated', owner: notifyOwner(), hasSubscription: Boolean(subscription) });
    if (action !== 'forget') return;
    if (subscription) await dropSubscription(subscription);
    setOwner(null);
  } catch {
    // Tried again on the next signed-out load.
  }
}

// On sign-out: remove this browser's subscription from the server, then
// unsubscribe. Best effort and quick: it never throws, the request is given
// up after requestMs, and the whole thing after totalMs, so signing out
// never waits on it or fails because of it.
export async function forgetSubscription({ requestMs = 1500, totalMs = 2500 } = {}) {
  const work = (async () => {
    setOwner(null);
    const subscription = await currentSubscription();
    if (subscription) await dropSubscription(subscription, { requestMs });
  })().catch(() => {});
  let timer;
  await Promise.race([work, new Promise((resolve) => (timer = setTimeout(resolve, totalMs)))]);
  clearTimeout(timer);
}
