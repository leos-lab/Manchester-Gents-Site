// Updates as the app opens, and the pop-up when it was already open
// (src/lib/appUpdate.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHECK_MS, GIVE_UP_MS, SHOW_MS, OFFER_AGAIN_MS, RECHECK_MS, MIN_AWAY_MS, PLACE_MS,
  barShown, canInterrupt, dueOnReturn, estimateFor, etaText, launchStep, offerNow, placeToOpen
} from '../src/lib/appUpdate.js';

const checking = { isStartupProcedureRunning: true, isChecking: true };
const downloading = { isStartupProcedureRunning: true, isUpdateAvailable: true, isDownloading: true };
const ready = { isUpdateAvailable: true, isUpdatePending: true };

test('opening: waits for the check, but not for long', () => {
  assert.equal(launchStep({ updates: checking, sinceOpen: 0 }), 'wait');
  assert.equal(launchStep({ updates: checking, sinceOpen: CHECK_MS - 1 }), 'wait');
  assert.equal(launchStep({ updates: checking, sinceOpen: CHECK_MS }), 'open');
});

test('opening: straight in with nothing new, no signal, or just reopened', () => {
  assert.equal(launchStep({ updates: { isStartupProcedureRunning: false }, sinceOpen: 0 }), 'open');
  assert.equal(launchStep({ updates: { ...checking, checkError: new Error('offline') }, sinceOpen: 0 }), 'open');
  assert.equal(launchStep({ updates: { ...ready, restartCount: 1 }, sinceOpen: 0 }), 'open');
});

test('opening: shows the update, long enough to read, then reopens', () => {
  assert.equal(launchStep({ updates: downloading, sinceOpen: 200, sinceShown: 0 }), 'show');
  assert.equal(launchStep({ updates: ready, sinceOpen: 300, sinceShown: SHOW_MS - 1 }), 'show');
  assert.equal(launchStep({ updates: ready, sinceOpen: 9000, sinceShown: SHOW_MS }), 'reopen');
});

test('opening: a slow or failed download lets them in', () => {
  assert.equal(launchStep({ updates: downloading, sinceOpen: 9000, sinceShown: GIVE_UP_MS - 1 }), 'show');
  assert.equal(launchStep({ updates: downloading, sinceOpen: 9000, sinceShown: GIVE_UP_MS }), 'open');
  assert.equal(launchStep({ updates: { isUpdateAvailable: true, downloadError: new Error('x') }, sinceOpen: 500, sinceShown: 100 }), 'open');
});

test('the time left: from the last one on this phone, within reason', () => {
  assert.equal(estimateFor(null), 6000);
  assert.equal(estimateFor(4000), 4000);
  assert.equal(estimateFor(100), 2000);
  assert.equal(estimateFor(60_000), GIVE_UP_MS);
  assert.equal(estimateFor('nonsense'), 6000);
  assert.equal(etaText({ elapsed: 0, estimate: 6000 }), 'About 6 seconds left');
  assert.equal(etaText({ elapsed: 3500, estimate: 6000 }), 'About 3 seconds left');
  assert.equal(etaText({ elapsed: 5000, estimate: 6000 }), 'Nearly there');
  assert.equal(etaText({ elapsed: 9000, estimate: 6000 }), 'Nearly there');
});

test('the bar never looks finished before it is', () => {
  assert.equal(barShown({ elapsed: 0, estimate: 6000 }), 0);
  assert.equal(barShown({ elapsed: 3000, estimate: 6000 }), 0.5);
  assert.equal(barShown({ elapsed: 60_000, estimate: 6000 }), 0.95);
  assert.equal(barShown({ elapsed: 10, estimate: 6000, ready: true }), 1);
});

test('coming back: looks again after a real break, not every time', () => {
  assert.equal(dueOnReturn({ away: MIN_AWAY_MS, sinceCheck: RECHECK_MS }), true);
  assert.equal(dueOnReturn({ away: MIN_AWAY_MS - 1, sinceCheck: RECHECK_MS }), false);
  assert.equal(dueOnReturn({ away: MIN_AWAY_MS, sinceCheck: RECHECK_MS - 1 }), false);
});

test('the pop-up waits for a good moment', () => {
  const ok = { id: 'u1', now: 1000, path: '/home', busy: false, active: true, offered: null };
  assert.equal(offerNow(ok), true);
  assert.equal(offerNow({ ...ok, id: null }), false);
  assert.equal(offerNow({ ...ok, active: false }), false);
  assert.equal(offerNow({ ...ok, busy: true }), false, 'a message or photo unsent');
  assert.equal(offerNow({ ...ok, path: '/edit-profile' }), false);
});

test('"Later" is left alone for a day, unless there is a newer one', () => {
  const ok = { id: 'u1', now: OFFER_AGAIN_MS - 1, path: '/home', busy: false, active: true, offered: { id: 'u1', at: 0 } };
  assert.equal(offerNow(ok), false);
  assert.equal(offerNow({ ...ok, now: OFFER_AGAIN_MS }), true);
  assert.equal(offerNow({ ...ok, id: 'u2' }), true);
});

test('only screens with nothing half-typed are interrupted', () => {
  for (const path of ['/home', '/events', '/members', '/chats', '/profile', '/home/member/12', '/events/event/ball', '/chats/chat/3', '/chat/3', '/event/9', '/events/gallery/4'])
    assert.equal(canInterrupt(path), true, path);
  for (const path of ['/', '/edit-profile', '/register', '/sign-in', '/rsvp', '/report', '/reset-password', '/verify-email', '/whats-new', '/home/admin/event-form', '/home/admin', '/send-photos', '', null])
    assert.equal(canInterrupt(path), false, String(path));
});

test('the place they were headed: once, and not much later', () => {
  assert.equal(placeToOpen({ path: '/chat/3', at: 0 }, 1000), '/chat/3');
  assert.equal(placeToOpen({ path: '/chat/3', at: 0 }, PLACE_MS + 1), null);
  assert.equal(placeToOpen({ path: '/chat/3', at: 5000 }, 1000), null, 'the clock went back');
  assert.equal(placeToOpen(null, 0), null);
  assert.equal(placeToOpen({ path: 5, at: 0 }, 0), null);
});

test('every tab has its first screen behind one the app opens on, for a way back', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const tab of ['home', 'events', 'members', 'chats', 'profile']) {
    const layout = await readFile(new URL(`../app/(tabs)/${tab}/_layout.js`, import.meta.url), 'utf8');
    assert.match(layout, /unstable_settings = \{ anchor: 'index' \}/, tab);
  }
});
