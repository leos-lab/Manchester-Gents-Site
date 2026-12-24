// Every link to our own site in every email we send opens the app when it's on
// the phone (lib/emailLinks.js); links to other sites are left alone.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { db, load, mail, reset } from './helpers/site.mjs';
import { emailLinkPath } from '../mobile/src/lib/emailLinks.js';

const SITE = 'https://www.manchestergents.com';
Object.assign(process.env, { MCR_BASE_URL: SITE, NEXTAUTH_SECRET: 'test', SMTP_HOST: 'x', SMTP_USER: 'x', SMTP_PASS: 'x' });
const emails = await load('lib/email.js');
const { appFirst, emailLinkPage, openInApp } = await load('lib/emailLinks.js');
const { unsubscribeUrl } = await load('lib/unsubscribe.js');

beforeEach(() => reset());

const night = { when: 'Friday 8 January', where: 'The Lodge' };
const to = 'a@example.com';
const off = () => unsubscribeUrl('me');
const EVERY = {
  sendPasswordResetEmail: () => ({ to, name: 'A', resetUrl: `${SITE}/reset-password?token=abc` }),
  sendEmailConfirmationEmail: () => ({ to, name: 'A', confirmUrl: `${SITE}/verify-email?token=abc`, expiryHours: 24 }),
  sendWelcomeEmail: () => ({ to, name: 'A', eventsUrl: `${SITE}/events` }),
  sendRsvpReminderEmail: () => ({ to, name: 'A', eventTitle: 'Winter Ball', eventUrl: `${SITE}/events/winter-ball`, night, unsubscribeUrl: off() }),
  sendAdminMessageEmail: () => ({ to, name: 'A', title: 'News', body: 'Hello', action: { label: 'Open Manchester Gents', url: SITE }, unsubscribeUrl: off() }),
  sendBetaInviteEmail: () => ({ to, platform: 'ANDROID', androidAppUrl: 'https://play.google.com/x', androidGroupUrl: 'https://groups.google.com/y' }),
  sendTesterInviteEmail: () => ({ to, name: 'A', pageUrl: `${SITE}/selected-beta-tester` }),
  sendTesterAndroidEmail: () => ({ to, name: 'A', googleEmail: 'a@gmail.example', androidAppUrl: 'https://play.google.com/x' }),
  sendTesterFeedbackEmail: () => ({ tester: { name: 'A', email: to }, task: 'rsvp', body: 'Hello', kind: 'IDEA', device: 'iPhone, app' }),
  sendTesterGoogleEmail: () => ({ tester: { name: 'A', email: to }, googleEmail: 'a@gmail.example' }),
  sendReportEmail: () => ({ what: 'a member', reason: 'Spam or scam' }),
  sendReportReminderEmail: () => ({ heading: 'Report due in 6 hours', waiting: 'Nobody has dealt with it yet.' })
};

test('this covers every email there is', () => {
  const names = [...readFileSync(new URL('../lib/email.js', import.meta.url), 'utf8').matchAll(/^export (?:async )?function (send\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(names.sort(), Object.keys(EVERY).sort());
});

for (const [name, content] of Object.entries(EVERY)) {
  test(`${name}: our own links open the app, others are untouched`, async () => {
    await emails[name](content());
    const [{ html, text, headers }] = mail;
    const links = [...html.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&')).concat(text.match(/https?:\/\/\S+/g) || []);
    const own = links.filter((url) => new URL(url).origin === SITE);
    assert.ok(own.length, 'the logo at least');
    for (const url of own) {
      const { pathname, search } = new URL(url);
      if (pathname === '/verify-email') continue; // the app's from the start
      if (/^\/(selected-beta-tester|admin\/(beta-testers|chat-reports))$/.test(pathname)) continue; // only on the website
      assert.match(pathname, /^\/go\//, url);
      // Without the app it's the page it always was, and the app knows it too.
      assert.ok(emailLinkPage(pathname), url);
      const screen = emailLinkPath(url);
      if (pathname !== '/go/home') assert.notEqual(screen, '/', url);
      if (search) assert.ok(screen.endsWith(search), url);
    }
    // The mail app calls this one itself, so it stays the website's.
    if (headers) assert.match(headers['List-Unsubscribe'], new RegExp(`^<${SITE}/api/email/unsubscribe\\?t=`));
    assert.ok(!links.some((url) => new URL(url).origin !== SITE && url.includes('/go/')));
  });
}

test('there and back: a link for an email is always for the page it was made from', () => {
  for (const path of ['/', '/events', '/events/winter-ball', '/reset-password', '/api/email/unsubscribe']) {
    assert.equal(emailLinkPage(new URL(appFirst(`${SITE}${path}`, SITE)).pathname), path);
  }
  for (const url of [`${SITE}/privacy`, `${SITE}/support-the-club`, `${SITE}/verify-email?token=a`, 'https://instagram.com/manchestergents', 'not a link', null]) {
    assert.equal(appFirst(url, SITE), url);
  }
});

test('turning emails off in the app: only by asking, and it says when a link has expired', async () => {
  await db.user.create({ data: { id: 'me', emailNews: true } });
  const { POST } = await load('app/api/email/unsubscribe/route.js');
  const ask = (url) => POST(new Request(url, { method: 'POST', headers: { 'x-mg-client': 'app' } }));
  const bad = await ask(`${SITE}/api/email/unsubscribe?t=nope`);
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).code, 'expired');
  assert.equal((await db.user.findUnique({ where: { id: 'me' } })).emailNews, true);
  assert.deepEqual(await (await ask(unsubscribeUrl('me'))).json(), { success: true });
  assert.equal((await db.user.findUnique({ where: { id: 'me' } })).emailNews, false);
});

test('“Open the app” on the page goes to the same place as the email’s link did', () => {
  for (const path of ['/', '/events', '/events/winter-ball']) {
    const { link } = openInApp(path);
    assert.equal(emailLinkPath(`mcrgents://${link}`), emailLinkPath(appFirst(`${SITE}${path}`, SITE)), path);
  }
  // Never where the address has a one-time code in it, or a page the app doesn't have.
  for (const path of ['/reset-password', '/verify-email', '/api/email/unsubscribe', '/privacy', '/events/x/photos']) assert.equal(openInApp(path), null, path);
});
