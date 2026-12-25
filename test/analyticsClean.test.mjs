// What's tidied off a visit before anything is saved (lib/analytics).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { load } from './helpers/site.mjs';

const { PAGES, pagePattern, cleanTag, referrerSite, deviceFrom, isBot, ukDay, dayDate } = await load('lib/analytics/clean.js');
const { countingOn, appCountingOn } = await load('lib/analytics/settings.js');
const { afterReply, settled } = await load('lib/analytics/afterReply.js');

test('pages are saved as patterns, never a handle, room or token', () => {
  assert.equal(pagePattern('/'), '/');
  assert.equal(pagePattern('/members/alfie_1'), '/members/[handle]');
  assert.equal(pagePattern('/chat'), '/chat');
  assert.equal(pagePattern('/chat/abc123'), '/chat/[room]');
  assert.equal(pagePattern('/events/spring-social/'), '/events/spring-social');
  assert.equal(pagePattern('/events/spring-social/photos'), '/events/spring-social/photos');
  assert.equal(pagePattern('/events/Bad Slug%20<x>'), 'other');
  assert.equal(pagePattern(`/events/${'a'.repeat(81)}`), 'other');
  assert.equal(pagePattern('/events/spring-social/abc'), 'other');
  assert.equal(pagePattern('/reset-password?token=abc'), '/reset-password');
  assert.equal(pagePattern('/privacy#cookies'), '/privacy');
  assert.equal(pagePattern('/anything-else/abc'), 'other');
  for (const p of ['/admin', '/admin/members', '/events/spring-social/admin', '/events/spring-social/admin/door', '/api/visit', '/adults-only', null, undefined, 5, '', 'events']) {
    assert.equal(pagePattern(p), null, String(p));
  }
});

// The folders under app/ that have a page, as routes.
const routes = (dir = new URL('../app/', import.meta.url), path = '') =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return routes(new URL(`${entry.name}/`, dir), `${path}/${entry.name}`);
    return /^page\.(js|jsx|ts|tsx)$/.test(entry.name) ? [path || '/'] : [];
  });

test('every page on the site is listed, so a new one can’t be forgotten', () => {
  const counted = routes().filter((route) => !/^\/(admin|adults-only)(\/|$)|^\/events\/\[slug\]\/admin(\/|$)/.test(route));
  assert.deepEqual([...PAGES].sort(), counted.filter((route) => !route.includes('[')).sort());
  for (const route of counted.filter((r) => r.includes('['))) {
    const address = route.replace('[slug]', 'spring-social').replace('[id]', 'alfie_1');
    const saved = route.startsWith('/members/') ? '/members/[handle]' : address;
    assert.equal(pagePattern(address), saved, `${route} isn’t listed in lib/analytics/clean.js`);
  }
});

test('tags are short and plain', () => {
  assert.equal(cleanTag('  Instagram Bio '), 'instagram bio');
  assert.equal(cleanTag('x'.repeat(200)).length, 60);
  assert.equal(cleanTag('someone@example.com'), null); // an address isn't a campaign
  assert.equal(cleanTag(`${'x'.repeat(80)}@example.com`), null);
  for (const v of ['', '   ', undefined, null, 5]) assert.equal(cleanTag(v), null);
  for (const v of ['spring_social-2027', 'story + post v1.2', 'café soirée', 'हिन्दी']) assert.equal(cleanTag(v), v);
  // Links, paths and tokens aren't campaigns, however far along the sign is.
  const not = ['ig?igsh=abc123', 'https://www.example.com/reset-password?token=abc', '/members/alfie_1', '/chat/abc123', 'someone%40example.com', 'a&token=abc', `${'x'.repeat(80)}/abc`];
  for (const v of not) assert.equal(cleanTag(v), null, v);
});

test('a referrer keeps only the site, and never our own', () => {
  const ours = 'www.manchestergents.com';
  assert.equal(referrerSite('https://l.instagram.com/?u=secret', ours), 'instagram.com');
  assert.equal(referrerSite('https://lm.facebook.com/l.php?u=secret', ours), 'facebook.com');
  assert.equal(referrerSite('https://m.facebook.com/', ours), 'facebook.com');
  assert.equal(referrerSite('https://www.google.co.uk/search?q=x', ours), 'google.co.uk');
  assert.equal(referrerSite('android-app://com.instagram.android/', ours), 'com.instagram.android');
  assert.equal(referrerSite('https://manchestergents.com/events', ours), null);
  assert.equal(referrerSite('http://localhost:3000/events', 'localhost:3000'), null);
  for (const v of ['not a url', '', undefined, 'file:///Users/x', 'android-app://a%40b/']) assert.equal(referrerSite(v, ours), null, String(v));
});

test('the UK day, in summer too', () => {
  assert.equal(ukDay(new Date('2027-06-30T23:30:00Z')), '2027-07-01');
  assert.equal(ukDay(new Date('2027-01-01T23:30:00Z')), '2027-01-01');
  assert.match(ukDay(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(dayDate('2027-07-01').toISOString(), '2027-07-01T00:00:00.000Z');
});

const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const INSTAGRAM = `${IPHONE} Instagram 350.0.0.0 (iPhone15,3; iOS 18_0; en_GB)`;
const FACEBOOK = `${IPHONE} [FBAN/FBIOS;FBAV/480.0.0.0;FBDV/iPhone15,3]`;
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const ANDROID_TABLET = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

test('bots, and Instagram’s browser isn’t one', () => {
  const bots = [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/130.0 Safari/537.36',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'WhatsApp/2.23.20.0 A',
    'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
    'mg-uptime',
    'Mozilla/5.0+(compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)',
    'curl/8.7.1',
    'Wget/1.21.4',
    'python-requests/2.32.0',
    'Go-http-client/2.0',
    'node',
    'PHP/8.3',
    'php-requests',
    'GuzzleHttp/7 PHP/8.3',
    'Ruby',
    '',
    undefined
  ];
  for (const ua of bots) assert.equal(isBot(ua), true, String(ua));
  const cubot = 'Mozilla/5.0 (Linux; Android 10; CUBOT P40) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
  const php110 = 'Mozilla/5.0 (Linux; Android 13; PHP110 Build/TP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 Instagram 350.0.0.0 Android';
  for (const ua of [INSTAGRAM, FACEBOOK, SAFARI, IPHONE, ANDROID, IPAD, WINDOWS, cubot, php110]) assert.equal(isBot(ua), false, ua);
});

test('phone, tablet or computer', () => {
  for (const ua of [IPHONE, INSTAGRAM, ANDROID]) assert.equal(deviceFrom(ua), 'phone', ua);
  for (const ua of [IPAD, ANDROID_TABLET]) assert.equal(deviceFrom(ua), 'tablet', ua);
  for (const ua of [SAFARI, WINDOWS, '', undefined]) assert.equal(deviceFrom(ua), 'computer', String(ua));
});

test('counting can be switched off, and the apps’ is off until switched on', (t) => {
  const before = { ANALYTICS_OFF: process.env.ANALYTICS_OFF, COUNT_APPS: process.env.COUNT_APPS };
  t.after(() => {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  delete process.env.ANALYTICS_OFF;
  delete process.env.COUNT_APPS;
  assert.equal(countingOn(), true);
  assert.equal(appCountingOn(), false);
  process.env.COUNT_APPS = '1';
  assert.equal(appCountingOn(), true);
  process.env.ANALYTICS_OFF = '1';
  assert.equal(countingOn(), false);
  assert.equal(appCountingOn(), false);
});

test('work after the reply finishes, and a failure only logs its kind', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const done = [];
  afterReply(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    done.push('slow');
  });
  afterReply(async () => {
    throw Object.assign(new Error('secret detail'), { code: 'P2021' });
  });
  afterReply(() => {
    throw new TypeError('secret detail');
  });
  assert.deepEqual(done, []); // not waited for
  await settled();
  assert.deepEqual(done, ['slow']);
  assert.deepEqual(log.mock.calls.map((c) => c.arguments.at(-1)).sort(), ['P2021', 'TypeError']);
  assert.ok(!JSON.stringify(log.mock.calls.map((c) => c.arguments)).includes('secret detail'));
});
