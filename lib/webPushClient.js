// Browser notifications on the website: the browser side (service worker,
// subscription, the website's /api/v1/web-push). Used by
// components/ServiceWorker.js (register, and re-save on each signed-in
// load), components/chat/NotificationsBanner.js (turn on) and
// lib/signOut.js (clean up). Tested in test/webPushClient.test.mjs.
import { keyBytes, keyChanged } from './webNotify.js';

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
// or if it was made with an older key), saved to the member. Saving the same
// one again is harmless. Throws if any step fails.
export async function subscribeAndSave(publicKey) {
  await registerWorker();
  const registration = await within(READY_MS, navigator.serviceWorker.ready, 'The service worker isn’t ready.');
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && keyChanged(subscription.options?.applicationServerKey, publicKey)) {
    await subscription.unsubscribe().catch(() => {});
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  }
  await save(subscription);
  return subscription;
}

// Each signed-in load, when notifications are allowed: save this browser's
// subscription again, or subscribe again if it's gone (a password change
// removes them all on the server; a browser can drop one too).
export async function syncSubscription() {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const publicKey = await getPublicKey();
  if (!publicKey) return;
  await subscribeAndSave(publicKey);
}

// On sign-out: remove this browser's subscription from the server, then
// unsubscribe. Best effort and quick: it never throws, the request is given
// up after requestMs, and the whole thing after totalMs, so signing out
// never waits on it or fails because of it.
export async function forgetSubscription({ requestMs = 1500, totalMs = 2500 } = {}) {
  const work = (async () => {
    if (!workerSupported()) return;
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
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
      // The push service tells the chat server it's gone on the next send.
    } finally {
      clearTimeout(timer);
    }
    await subscription.unsubscribe();
  })().catch(() => {});
  let timer;
  await Promise.race([work, new Promise((resolve) => (timer = setTimeout(resolve, totalMs)))]);
  clearTimeout(timer);
}
