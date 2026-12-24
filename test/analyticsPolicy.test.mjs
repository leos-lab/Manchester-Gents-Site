// What the privacy policy says about counting (npm run test:unit). The app
// parts appear only once app counting is on, and the website and the app show
// the same words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { db, load } from './helpers/site.mjs';

const { privacyPolicyFor } = await load('lib/consentContent.js');
// Loaded before COUNT_APPS is set below: each must read it when asked.
const { default: PrivacyPage } = await load('app/privacy/page.js');
const { GET } = await load('app/api/v1/content/route.js');

db.event = { findMany: async () => [], findFirst: async () => null };
db.siteSetting = { findUnique: async () => null, findMany: async () => [] };

const APP_ONLY = /Android version|random number|App updates|App versions|which updates it has had|in your profile in the app|stop the app sending/i;
const text = (apps) => JSON.stringify(privacyPolicyFor({ apps }));
const section = (apps, id) => JSON.stringify(privacyPolicyFor({ apps }).sections.find((each) => each.id === id).body);

for (const apps of [false, true]) {
  test(`apps ${apps}: says what we count ourselves, without cookies, and how to stop it`, () => {
    assert.doesNotMatch(text(apps), /we don’t use analytics/i);
    assert.match(section(apps, 'who-helps'), /we don’t use anyone else’s analytics or tracking tools\. We keep a few simple counts of our own, described above\./);
    assert.deepEqual(privacyPolicyFor({ apps }).sections.find((each) => each.id === 'cookies').body, [
      'The website uses only the cookies it needs to keep you signed in and secure. The one addition is the payment window on the website: it’s Stripe’s, and opening it sets Stripe’s own cookies, to take the payment and prevent fraud. We use no analytics or advertising cookies, so there’s nothing to accept.',
      'We count visits ourselves, without cookies. A few of your choices, such as not counting your visits, are saved on your own device.'
    ]);
    const visits = privacyPolicyFor({ apps }).sections.find((each) => each.id === 'what-we-keep').body[0].list.find((item) => item.lead === 'Visits to the website');
    assert.equal(
      visits.text,
      'we count visits: the page, the site or link that brought you, your country, region and nearest town (a rough guess from your internet connection), and whether you’re on a phone, tablet or computer. To count people rather than pages, we turn your internet address and browser type into a code that changes every day, and we don’t keep either of them. We don’t save your name or account with any of it (our legitimate interests). You can turn it off on the privacy page of our website. If you join on our website, we count that too, with only the day and what brought you.'
    );
    assert.match(section(apps, 'what-we-keep'), /How you sign in.*Visits to the website/);
    assert.match(section(apps, 'who-can-see-it'), /Only the people who run the website and app at PinstripeHQ see how you sign in and the visit numbers\./);
    assert.match(section(apps, 'how-long'), /\["How you sign in","Until you delete your account, or 12 months after you last used it"\],\["Visits to the website","13 months"\]/);
    assert.match(section(apps, 'your-rights'), /Ask us if you’d rather we didn’t keep how you sign in\./);
    // The app has no switch on the page, so nothing points at one.
    assert.doesNotMatch(text(apps), /\bbelow[^.]*switch|switch[^.]*\bbelow|turn (it|that) off below/i);
  });

  test(`apps ${apps}: the plain paragraphs have every section and the date`, () => {
    const { sections, paragraphs, updated } = privacyPolicyFor({ apps });
    for (const { title } of sections) assert.ok(paragraphs.includes(title), title);
    assert.equal(updated, '24 December 2026');
    assert.equal(paragraphs.at(-1), `Last updated ${updated}.`);
  });
}

const signingIn = (apps) => privacyPolicyFor({ apps }).sections.find((each) => each.id === 'what-we-keep').body[0].list.find((item) => item.lead === 'How you sign in').text;

test('how you sign in: the times kept, signing out included, and not the phone or computer', () => {
  assert.equal(
    signingIn(false),
    'when you signed in to the website, when you last used it and when you signed out. We don’t keep which phone or computer it was. It helps us see how the club uses the site and decide what to improve (our legitimate interests).'
  );
  assert.equal(
    signingIn(true),
    'whether you use the iPhone app, the Android app or the website, when you signed in, when you last used it and when you signed out. In the app we also keep your iOS or Android version and the app’s version. We don’t keep which phone or computer it was. It helps us see how the club uses them and decide what to improve (our legitimate interests). You can stop the app sending these versions in your profile.'
  );
});

test('app updates: everything that’s kept of a copy, and that turning it off deletes it', () => {
  const updates = privacyPolicyFor({ apps: true }).sections.find((each) => each.id === 'what-we-keep').body[0].list.find((item) => item.lead === 'App updates').text;
  assert.equal(
    updates,
    'the app tells our update server which version of the app you have, with a random number for that copy of the app, so we can see that updates arrive. We keep whether it’s on an iPhone or Android, which updates it has had and which failed, when we first saw it on each version, and when we last saw it. We don’t save your name or account with any of it (our legitimate interests). You can turn it off in your profile in the app, and we then delete what we’ve kept the next time the app checks for updates.'
  );
});

test('the app parts wait for app counting', () => {
  assert.doesNotMatch(text(false), APP_ONLY);
  assert.doesNotMatch(text(false), /iPhone app, the Android app/);
  assert.match(section(false, 'what-we-keep'), /when you signed in to the website, when you last used it and when you signed out\./);
  assert.match(text(true), /whether you use the iPhone app, the Android app or the website/);
  assert.match(text(true), /Android version/);
  assert.match(text(true), /random number/);
  assert.match(section(true, 'how-long'), /\["App versions and updates","12 months after that copy of the app was last used, or sooner if you turn it off"\]/);
});

test('the page and the app’s reply follow COUNT_APPS as it is when asked', async (t) => {
  t.after(() => {
    delete process.env.COUNT_APPS;
    delete process.env.ANALYTICS_OFF;
  });
  const shown = async () => ({
    page: renderToStaticMarkup(await PrivacyPage()),
    app: (await (await GET(new Request('https://club.invalid/api/v1/content'))).json()).privacy
  });
  for (const [countApps, off, apps] of [[undefined, undefined, false], ['1', undefined, true], ['0', undefined, false], ['1', '1', false]]) {
    for (const [name, value] of Object.entries({ COUNT_APPS: countApps, ANALYTICS_OFF: off })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    const { page, app } = await shown();
    assert.equal(page.includes('random number'), apps);
    assert.deepEqual(app, privacyPolicyFor({ apps }));
    assert.deepEqual(Object.keys(app), ['title', 'updated', 'sections', 'paragraphs']);
  }
});
