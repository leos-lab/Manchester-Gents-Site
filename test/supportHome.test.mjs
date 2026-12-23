// The invitation at the foot of the home page (npm run test:unit): only for
// signed-in members who aren't supporters. The database and sign-in are the
// stand-ins from helpers/site.mjs.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import { cookie, db, load, reset } from './helpers/site.mjs';

// The admin's photo tools, which plain Node can't import.
const nothing = `data:text/javascript,${encodeURIComponent('export default () => null;')}`;
register(
  `data:text/javascript,${encodeURIComponent(`
    export async function resolve(specifier, context, next) {
      if (specifier === 'next/image' || specifier.startsWith('react-easy-crop')) return { url: ${JSON.stringify(nothing)}, shortCircuit: true };
      return next(specifier, context);
    }`)}`,
  import.meta.url
);

// A made-up Stripe set-up for a local copy, so supporting is switched on.
const SETTINGS = {
  NEXTAUTH_URL: 'http://localhost:3000',
  STRIPE_SECRET_KEY: 'sk_test_madeup',
  STRIPE_PUBLISHABLE_KEY: 'pk_test_madeup',
  STRIPE_WEBHOOK_SECRET: 'whsec_madeup',
  STRIPE_PRODUCT_ID: 'prod_madeup'
};

// Every other table is empty.
const empty = { findUnique: async () => null, findFirst: async () => null, findMany: async () => [], count: async () => 0 };
for (const name of ['event', 'eventSignup', 'photoNoticeConfig', 'comingSoonConfig', 'photo', 'notification']) db[name] ??= empty;

const { default: HomePage } = await load('app/page.js');

const JAN = new Date('2027-01-14T00:00:00Z');
const FEB = new Date('2027-02-14T00:00:00Z');
const ASK = 'If the club means something to you,';

const signIn = (emailVerified = true) => {
  cookie.session = { user: { id: 'me', firstName: 'Morgan', role: 'MEMBER', emailVerified }, supportOpen: true };
};
const member = (id) => db.user.create({ data: { id, firstName: id, instagramHandle: id, email: `${id}@example.com`, emailVerifiedAt: JAN } });
const chipsIn = (userId, extra) =>
  db.supporter.create({ data: { userId, stripeCustomerId: `cus_${userId}`, status: 'active', amountPence: 1234, since: JAN, paidUntil: FEB, ...extra } });
const home = async () => renderToStaticMarkup(await HomePage()).replaceAll('&#x27;', '’');
const invite = (markup) => markup.match(/<section id="support".*?<\/section>/s)?.[0];

beforeEach(async () => {
  reset();
  Object.assign(process.env, SETTINGS);
  await member('me');
  signIn();
});

test('a member who isn’t a supporter: the invitation, last on the page, with one link', async () => {
  const markup = await home();
  const section = invite(markup);
  assert.ok(section.includes(ASK));
  assert.ok(section.includes('If you’d rather not, nothing changes.'));
  assert.deepEqual([...section.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g)].map((m) => [m[1], m[2]]), [['/support-the-club', 'Support the club']]);
  assert.match(markup, /<section id="support".*?<\/section><\/main><footer/s);
});

test('it comes after “Get the app”, whose short buttons keep their full names', async () => {
  await db.globalSetting.create({ data: { key: 'homeContent', value: JSON.stringify({ iosAppUrl: 'https://apps.apple.com/x', androidAppUrl: 'https://play.google.com/x' }) } });
  const markup = await home();
  assert.match(markup, /<a [^>]*aria-label="Get the app for iPhone"[^>]*><span[^>]*>Get the app for\u00a0<\/span>iPhone<\/a>/);
  assert.match(markup, /<a [^>]*aria-label="Get the app for Android"[^>]*><span[^>]*>Get the app for\u00a0<\/span>Android<\/a>/);
  assert.ok(markup.indexOf('Get the app for Android') < markup.indexOf('<section id="support"'));
  assert.match(markup, /<section id="support".*?<\/section><\/main><footer/s);
});

test('how many already do, in words that fit, and never an amount', async () => {
  assert.doesNotMatch(invite(await home()), /already/);
  await member('a');
  await chipsIn('a');
  assert.ok(invite(await home()).includes('1 member already does.'));
  await member('b');
  await chipsIn('b', { shown: false });
  const section = invite(await home());
  assert.ok(section.includes('2 members already do.'));
  assert.doesNotMatch(section, /£|\d\.\d\d|1234/);
});

for (const [state, extra] of [
  ['paying', {}],
  ['whose card failed', { status: 'past_due' }],
  ['who has cancelled but paid to the end of the month', { endsAt: FEB }]
]) {
  test(`a supporter ${state} isn’t asked`, async () => {
    await chipsIn('me', extra);
    assert.equal(invite(await home()), undefined);
  });
}

test('someone whose support has ended sees it again', async () => {
  await chipsIn('me', { status: 'canceled' });
  assert.ok(invite(await home()));
});

test('signed out, unconfirmed, or support off: nothing, and no supporter is read', async (t) => {
  const reads = [t.mock.method(db.supporter, 'findUnique'), t.mock.method(db.supporter, 'findMany')];
  const none = async (who) => {
    assert.doesNotMatch(await home(), /support-the-club|Support the club|chip in/i, who);
    assert.equal(reads.reduce((sum, read) => sum + read.mock.callCount(), 0), 0, who);
  };
  cookie.session = null;
  await none('signed out');
  signIn(false);
  await none('unconfirmed');
  signIn();
  delete process.env.STRIPE_PRODUCT_ID;
  await none('support off');
});

test('if supporters can’t be read, the home page is still there without it', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  t.mock.method(db.supporter, 'findUnique', async () => {
    throw new Error('down');
  });
  const markup = await home();
  assert.match(markup, /<footer/);
  assert.equal(invite(markup), undefined);
  assert.equal(log.mock.callCount(), 1);
});
