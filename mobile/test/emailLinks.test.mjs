import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emailLinkPath, keepForSignIn, membersOpen } from '../src/lib/emailLinks.js';
import { redirectSystemPath } from '../app/+native-intent.js';

const SITE = 'https://www.manchestergents.com';

test('a link in an email opens its screen, given whole or as a path', () => {
  for (const [path, screen] of [
    ['/go/home', '/'],
    ['/go/events', '/events'],
    ['/go/events/', '/events'],
    ['/go/events/winter-ball', '/events/event/winter-ball'],
    ['/go/events/winter-ball?utm=x', '/events/event/winter-ball'],
    ['/go/reset-password?token=a%2Bb', '/reset-password?token=a%2Bb'],
    ['/go/unsubscribe?t=a.b', '/unsubscribe?t=a.b'],
    // From a newer website than this app knows, or nonsense: the app opens.
    ['/go/something-new', '/'],
    ['/go/events/..%2Fadmin', '/events'],
    ['/go/events/a/b', '/'],
    ['/go', '/']
  ]) {
    assert.equal(emailLinkPath(path), screen, path);
    assert.equal(emailLinkPath(`${SITE}${path}`), screen, path);
    assert.equal(emailLinkPath(`mcrgents.dev:/${path}`), screen, path);
  }
  for (const other of ['/gorgeous', `${SITE}/events/winter-ball`, 'mcrgents://', `${SITE}/verify-email?token=a`, '', null]) assert.equal(emailLinkPath(other), null, other);
});

test('“Open Manchester Gents” leaves an app that’s already open where it was', () => {
  assert.equal(redirectSystemPath({ path: `${SITE}/go/home`, initial: false }), null);
  assert.equal(redirectSystemPath({ path: `${SITE}/go/home`, initial: true }), '/');
  assert.equal(redirectSystemPath({ path: `${SITE}/go/events/winter-ball`, initial: false }), '/events/event/winter-ball');
  // The confirm link and the app's own links are as they were.
  assert.equal(redirectSystemPath({ path: `${SITE}/verify-email?token=a`, initial: true }), `${SITE}/verify-email?token=a`);
  assert.equal(redirectSystemPath({ path: 'mcrgents://event/abc', initial: false }), '/events/event/abc');
});

test('a night opened before signing in is waiting afterwards, once and not for ever', () => {
  membersOpen(false);
  keepForSignIn('/events/event/winter-ball', 0);
  assert.equal(membersOpen(false, 1), null);
  assert.equal(membersOpen(true, 2), '/events/event/winter-ball');
  assert.equal(membersOpen(true, 3), null);
  // Signed in already: the link opens by itself, so nothing is kept for later.
  keepForSignIn('/events/event/other', 4);
  assert.equal(membersOpen(true, 5), null);
  // …unless the saved sign-in turns out to have run out as it opens.
  assert.equal(membersOpen(false, 2000), null);
  assert.equal(membersOpen(true, 60000), '/events/event/other');
  // Signing out later on isn't that.
  assert.equal(membersOpen(false, 120000), null);
  assert.equal(membersOpen(true, 121000), null);
  // Not after an hour, and not a password reset.
  membersOpen(false);
  keepForSignIn('/events', 0);
  assert.equal(membersOpen(true, 60 * 60 * 1000 + 1), null);
  membersOpen(false);
  keepForSignIn('/reset-password?token=a', 0);
  assert.equal(membersOpen(true, 1), null);
});
