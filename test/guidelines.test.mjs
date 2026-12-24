// The community guidelines page, what the privacy policy says to match, and
// how soon we say a report is looked at (npm run test:unit).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { db, load } from './helpers/site.mjs';
import { privacyPolicyFor } from '../lib/consentContent.js';

db.event = { findFirst: async () => null, findMany: async () => [] };
const { default: Guidelines } = await load('app/guidelines/page.js');
const page = renderToStaticMarkup(await Guidelines());
const words = (html) => html.replace(/<[^>]+>/g, '');

const REPORTS = 'We aim to look at every report within 24 hours, and always within 48.';

test('every section is on the page, listed alongside, in order', () => {
  const ids = [...page.matchAll(/<h2 id="([a-z-]+)"/g)].map(([, id]) => id).filter((id) => id !== 'also-reading' && id !== 'on-this-page');
  assert.deepEqual(ids, [
    'short-version', 'consent', 'welcoming', 'no-hate', 'photos', 'chats',
    // The app stores link to this one: it can't be renamed.
    'protecting-children',
    'illegal-content', 'outside-the-club', 'private-photos', 'complaints', 'our-own-rules'
  ]);
  for (const id of ids) assert.ok(page.includes(`href="#${id}"`), id);
});

test('says how soon a report is looked at, the same each time', () => {
  assert.equal(words(page).split(REPORTS).length - 1, 3, 'in the chats, illegal content, and complaints');
  assert.equal(words(page).split('24 hours').length - 1, 3);
});

test('someone with an urgent worry can email from the page', () => {
  assert.match(page, /<a href="mailto:hello@manchestergents\.com">hello@manchestergents\.com<\/a>/);
});

const policy = privacyPolicyFor({ apps: true });
const body = (id) => policy.sections.find((each) => each.id === id).body;

test('the privacy policy: complaints, the club’s inbox, and how long reports and emails stay', () => {
  assert.ok(body('what-we-keep')[0].list.some(({ lead, text }) => lead === 'Reports, blocks and complaints' && text.endsWith('Reports are also emailed to the club’s inbox.')));
  assert.ok(body('who-helps')[1].list.some((item) => item.startsWith('Google (Gmail, the club’s inbox: ')));
  const rows = Object.fromEntries(body('how-long')[0].table.rows);
  assert.match(rows.Reports, /we take your name off reports you made, except on our record of a reported chat photo/);
  assert.match(rows['Photos reported in a chat'], /we keep a hidden copy/);
  assert.match(rows['Photos locked because they may show someone under 18'], /^At least one year after we report them/);
  assert.match(rows['Emails and complaints you send us'], /^Two years after we last heard from you/);
  assert.match(body('your-rights').at(-1), /say it’s a complaint\. We’ll tell you we have it within 30 days/);
});

test('the privacy policy: deleting an account, with what stays as a list', () => {
  const [, first, stays, payments] = body('how-long');
  assert.match(first, /Some things stay:$/);
  assert.equal(stays.list.length, 6);
  assert.match(payments, /^If you’ve made payments on the website, any monthly payment ends first/);
});

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const sources = ['app', 'components', 'lib', 'mobile/app', 'mobile/src', 'chat-server/src'].flatMap((folder) =>
  readdirSync(fileURLToPath(new URL(folder, root)), { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .map((file) => `${folder}/${file}`)
);

test('nowhere promises a report is looked at within 24 hours, full stop', () => {
  // These 24 hours are about supporting the club.
  const OTHER = ['lib/support/terms.js'];
  const said = [];
  for (const path of sources) {
    if (OTHER.includes(path)) continue;
    read(path).split('\n').forEach((line, n) => {
      if (/^\s*\/\//.test(line) || !/within 24 hours/i.test(line)) return;
      said.push(path);
      assert.match(line, /within 24 hours, and always within 48/, `${path}:${n + 1}`);
    });
  }
  for (const path of ['components/ui/ReportButton.js', 'mobile/app/report.js', 'mobile/app/chat-info.js', 'mobile/src/screens/ChatRoom.js', 'lib/email.js']) assert.ok(said.includes(path), path);
});

test('wherever someone is asked to agree, the full guidelines are a tap away', () => {
  for (const path of ['components/AuthForm.js', 'components/EventSignupButton.js', 'components/profile/CommunityTerms.js']) {
    assert.match(read(path), /href="\/guidelines"[^>]*>\s*Read the full community guidelines/, path);
  }
  for (const path of ['mobile/app/info/[page].js', 'mobile/app/register.js', 'mobile/app/rsvp.js']) {
    assert.match(read(path), /<FullGuidelinesLink/, path);
  }
});

test('the website’s sign-up form says what their details are for, with the policy', () => {
  assert.match(read('components/AuthForm.js').replace(/\s+/g, ' '), /We use what you tell us to run your membership\.(\{' '\})? <TextLink [^>]*href="\/privacy"[^>]*> Read the privacy policy <\/TextLink> \./);
});
