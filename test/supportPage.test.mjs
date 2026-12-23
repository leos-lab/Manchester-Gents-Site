// /support-the-club (npm run test:unit): who gets in, what each kind of member
// sees, and that nobody else's amount is sent to the browser. Stripe and the
// database are the stand-ins from helpers/site.mjs.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cookie, db, load, reset, stripe, stripeError } from './helpers/site.mjs';

// A made-up Stripe set-up for a local copy, so supporting is switched on.
const SETTINGS = {
  NEXTAUTH_URL: 'http://localhost:3000',
  STRIPE_SECRET_KEY: 'sk_test_madeup',
  STRIPE_PUBLISHABLE_KEY: 'pk_test_madeup',
  STRIPE_WEBHOOK_SECRET: 'whsec_madeup',
  STRIPE_PRODUCT_ID: 'prod_madeup'
};

const { default: Page, metadata } = await load('app/support-the-club/page.js');
const { default: SupportPage } = await load('app/support-the-club/SupportPage.js');
const { isOpenBeforeEmailCheck } = await load('lib/emailCheck.js');
const { runningCosts } = await load('lib/support/costs.js');

const FEB14 = new Date('2027-02-14T00:00:00Z');
const PAYING = { status: 'active', amountPence: 499, since: new Date('2027-01-14T00:00:00Z'), paidUntil: FEB14 };
const NOT_HEARD = 'We haven’t heard from Stripe yet. If you’ve just paid, refresh this page in a minute.';

const person = (id, firstName) => db.user.create({ data: { id, firstName, instagramHandle: id, email: `${id}@example.com` } });
const chipsIn = (userId, extra) => db.supporter.create({ data: { userId, stripeCustomerId: `cus_${userId}`, ...PAYING, ...extra } });
const chippers = async (n, extra) => {
  for (let i = 1; i <= n; i += 1) {
    await person(`m${i}`, `Member${i}`);
    await chipsIn(`m${i}`, extra);
  }
};
const signIn = (emailVerified = true) => {
  cookie.session = { user: { id: 'me', firstName: 'Morgan', role: 'MEMBER', emailVerified } };
};

beforeEach(async () => {
  reset();
  Object.assign(process.env, SETTINGS);
  await person('me', 'Morgan');
  signIn();
});

const page = (searchParams = {}) => Page({ searchParams: Promise.resolve(searchParams) });
const html = async (searchParams) => renderToStaticMarkup(await page(searchParams)).replaceAll('&#x27;', '’');
const words = (markup) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const has = (markup, ...texts) => texts.forEach((text) => assert.ok(words(markup).includes(text), `shows “${text}”`));
const hasNot = (markup, ...texts) => texts.forEach((text) => assert.ok(!words(markup).includes(text), `doesn’t show “${text}”`));

test('support off: not found. Signed out on the way back from paying: sent to sign in and back. Unconfirmed: sent to confirm, unless already a supporter', async () => {
  delete process.env.STRIPE_PRODUCT_ID;
  await assert.rejects(page(), /not found/);
  process.env.STRIPE_PRODUCT_ID = SETTINGS.STRIPE_PRODUCT_ID;

  cookie.session = null;
  // Back from a bank's page in another browser: they still get their thank-you.
  await assert.rejects(page({ thanks: '1' }), { redirect: '/login?redirect=%2Fsupport-the-club%3Fthanks%3D1' });
  await assert.rejects(page({ back: '1' }), { redirect: '/login?redirect=%2Fsupport-the-club%3Fback%3D1' });

  signIn(false);
  await assert.rejects(page(), { redirect: '/verify-email?next=%2Fsupport-the-club' });
  await chipsIn('me');
  has(await html(), 'You’re a supporter.');
  // The browser's own gate leaves it to the page.
  assert.equal(isOpenBeforeEmailCheck('/support-the-club'), true);
  assert.equal(metadata.title, 'Support the club | Manchester Gents');
});

test('signed out: the page, with a way in, and nothing about any member', async () => {
  await chippers(4);
  await db.supporter.update({ where: { userId: 'm4' }, data: { shown: false } });
  await db.user.update({ where: { id: 'm1' }, data: { avatarUrl: 'https://cdn.example/m1.jpg' } });
  cookie.session = null;
  const markup = await html();
  has(
    markup,
    'If the club means something to you, you can help look after it.',
    '4 members support the club',
    'Some of our members chip in each month to help with those.',
    'Not a member yet? Join the club',
    'New here? Come to a night first. You don’t need to chip in to be part of it.',
    'What it costs to run'
  );
  assert.match(markup, /<a [^>]*href="\/login\?redirect=%2Fsupport-the-club"[^>]*>Sign in to support the club<\/a>/);
  hasNot(markup, 'Chip in £4.99 a month', 'Or choose another amount', 'Thank you To the members', 'rather not be named', 'How your badge will look');
  // Nor in what's sent to the browser with it: the page's own properties.
  const sent = JSON.stringify((await page()).props);
  for (const text of [markup, sent]) assert.doesNotMatch(text, /Member\d|\bm\d\b|cdn\.example|pk_test|cus_|"quiet":[1-9]/);
  assert.equal(stripe.calls.length, 0);
});

test('kept out of search engines', () => {
  assert.equal(metadata.robots.index, false);
});

test('not a supporter: the ask, the £4.99 button, the other amounts closed', async () => {
  await chippers(1);
  const markup = await html();
  has(markup, 'If the club means something to you, you can help look after it.', 'Chip in £4.99 a month', 'Or choose another amount', 'Your statement will say MANCHESTER GENTS.');
  assert.doesNotMatch(markup, /type="radio"|<dialog|js\.stripe\.com/);
  hasNot(markup, 'Thank you for looking after the club.', 'You’re a supporter.', NOT_HEARD);
  assert.doesNotMatch(markup, /donat/i);
});

test('a supporter: the thank-you, never the ask; next payment “£7.50 is on 14 February”', async () => {
  await chippers(2);
  await chipsIn('me', { amountPence: 750 });
  const markup = await html();
  has(markup, 'Thank you for looking after the club.', 'You’re a supporter.', 'Since January 2027. Your next payment of £7.50 is on 14 February.', 'Change amount', 'Card and payments', 'Cancel my support');
  hasNot(markup, 'If the club means something to you', 'Chip in', 'Stripe has emailed');
  assert.match(markup, /role="switch"[^>]*aria-checked="true"/);
});

test('dates are London’s: a payment due at 23:30 UTC in summer is the next day here', async () => {
  await chipsIn('me', { paidUntil: new Date('2027-07-14T23:30:00Z') });
  has(await html(), 'is on 15 July.');
});

test('cancelled: “It ends on 14 February…”, nothing more to cancel, button “Change your mind”', async () => {
  await chipsIn('me', { endsAt: FEB14 });
  const markup = await html();
  has(markup, 'Your support is ending.', 'It ends on 14 February, and your badge stays until then. You won’t be charged again. Thank you for everything you’ve put in.', 'Change your mind', 'Card and payments');
  hasNot(markup, 'Change amount', 'Cancel my support');
});

test('failed payment: “Your last payment didn’t go through.” and “Update your card”', async () => {
  await chipsIn('me', { status: 'past_due' });
  const markup = await html();
  has(markup, 'You’re a supporter.', 'Your last payment didn’t go through. Stripe will try again over the next two weeks, and your badge stays while it does.', 'Update your card', 'Cancel my support');
  hasNot(markup, 'Card and payments', 'Change amount', 'Your next payment');

  // Already set to end: never "You won't be charged again" while Stripe may still try.
  await db.supporter.update({ where: { userId: 'me' }, data: { endsAt: FEB14 } });
  const ending = await html();
  has(ending, 'You’re a supporter.', 'Your last payment didn’t go through. Stripe may try again until your support ends on 14 February.', 'Update your card', 'Cancel my support');
  hasNot(ending, 'You won’t be charged again', 'Change your mind', 'Change amount');
});

test('a hidden badge: the preview and the switch say so', async () => {
  await chipsIn('me', { shown: false });
  const { default: SupporterPanel } = await load('components/support/SupporterPanel.js');
  const support = { state: 'active', amountPence: 499, since: PAYING.since.toISOString(), nextPayment: FEB14.toISOString(), endsAt: null };
  const panel = (shown) => renderToStaticMarkup(createElement(SupporterPanel, { support: { ...support, shown }, name: 'Morgan', avatarUrl: null }));
  assert.match(panel(false), /aria-checked="false"/);
  hasNot(panel(false).replace(/Show that I’m a supporter/, ''), 'Supporter');
  has(panel(true), 'Morgan Supporter');
});

const stripeSub = (extra) => ({
  id: 'sub_me', customer: 'cus_me', status: 'active', start_date: PAYING.since / 1000, cancel_at: null, cancel_at_period_end: false,
  metadata: {}, items: { data: [{ id: 'si_1', current_period_end: FEB14 / 1000, price: { unit_amount: 1000 } }] }, ...extra
});

test('?thanks=1 and ?back=1 ask Stripe first', async () => {
  // Paid, but Stripe's message hasn't come.
  await chipsIn('me', { status: null, amountPence: null, since: null, paidUntil: null });
  stripe.subscriptions.rows.push(stripeSub());
  hasNot(await html(), 'You’re a supporter.');
  assert.equal(stripe.calls.length, 0, 'an ordinary visit never waits on Stripe');

  const joined = await html({ thanks: '1' });
  has(joined, 'Thank you. It means a lot.', 'Your next payment of £10 is on 14 February. Stripe has emailed your receipt.');
  hasNot(joined, NOT_HEARD, 'Since January');
  assert.match(joined, /settle/, 'the crown drops');
  assert.doesNotMatch(await html(), /settle/, 'only then');

  stripe.subscriptions.rows[0].cancel_at = FEB14 / 1000;
  has(await html({ back: '1' }), 'Your support is ending.');
});

test('?thanks=1 with nothing paid yet says so; Stripe down still shows the page', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const unpaid = await html({ thanks: '1' });
  has(unpaid, NOT_HEARD, 'Chip in £4.99 a month');
  assert.doesNotMatch(unpaid, /settle/);
  hasNot(await html({ back: '1' }), NOT_HEARD);

  await chipsIn('me', { status: null });
  stripe.fail = stripeError('StripeConnectionError', { message: 'me@example.com couldn’t be reached' });
  has(await html({ thanks: '1' }), NOT_HEARD);
  await db.supporter.update({ where: { userId: 'me' }, data: PAYING });
  has(await html({ back: '1' }), 'You’re a supporter.');
  assert.equal(logged.mock.callCount(), 2);
  assert.doesNotMatch(JSON.stringify(logged.mock.calls.map((c) => c.arguments)), /me@example/);
});

test('one supporter: “1 member supports the club”, no bar, no total; none: “Supporting the club”, no thank-you section', async () => {
  const none = await html();
  has(none, 'Supporting the club Support us for £4.99 a month.');
  assert.doesNotMatch(none, /class="track"|id="thanks/);

  await chippers(1);
  const one = await html();
  has(one, '1 member supports the club Support us for £4.99 a month.', 'Member1');
  assert.doesNotMatch(one, /class="track"/);
  hasNot(one, 'Together that’s');
});

test('the £47 is never in the card before there’s a total, where it reads as the price: only with the costs. A supporter isn’t asked again', async () => {
  const card = (markup) => markup.match(/<section class="fund".*?<\/section>/s)[0];
  const member = await html();
  cookie.session = null;
  const visitor = await html();
  for (const markup of [member, visitor]) {
    has(card(markup), 'Support us for £4.99 a month.');
    hasNot(card(markup), '£47');
    has(markup, 'cost about £47 a month', 'About, each month £47');
  }
  signIn();
  await chipsIn('me', { amountPence: 1000 });
  const mine = await html();
  has(card(mine), '1 member supports the club');
  hasNot(card(mine), 'Support us for', '£47');
  assert.doesNotMatch(mine, /class="under"/);
});

test('three or more: the bar and the total; costs covered: the rest in a softer gold', async () => {
  await chippers(4);
  const some = await html();
  has(some, '4 members support the club', 'Together that’s about £20 of the £47 a month it costs to run.');
  assert.match(some, /class="track" style="--to:40%"/);
  assert.doesNotMatch(some, /class="more"/);
  await db.supporter.update({ where: { userId: 'm1' }, data: { amountPence: 10000 } });
  const covered = await html();
  has(covered, 'That covers the £47 a month it costs to run.');
  assert.match(covered, /class="more"/);
});

test('the thank-you wall: linked, in order, and right however many would rather not be named', async () => {
  await chippers(4);
  const hide = (id) => db.supporter.update({ where: { userId: id }, data: { shown: false } });
  const all = await html();
  has(all, 'To the members who help look after the club.');
  hasNot(all, 'rather not be named');
  assert.match(all, /<a (?=[^>]*href="\/members\/m1")[^>]*aria-label="Member1, Supporter"/);
  assert.deepEqual([...all.matchAll(/href="\/members\/(m\d)"/g)].map(([, id]) => id), ['m1', 'm2', 'm3', 'm4']);
  await hide('m2');
  const one = await html();
  has(one, '4 members support the club', 'That includes one who’d rather not be named.');
  hasNot(one, 'Member2');
  await hide('m3');
  has(await html(), 'That includes 2 who’d rather not be named.');
  // Nobody to show: no empty wall, but they still count.
  await hide('m1');
  await hide('m4');
  const quiet = await html();
  has(quiet, '4 members support the club');
  assert.doesNotMatch(quiet, /id="thanks|rather not be named/);
});

test('the supporters’ note never claims others who aren’t there', async () => {
  await chipsIn('me');
  has(await html(), 'keep going because you chose to help.');
  await chippers(1);
  has(await html(), 'because you and one other member chose to help.');
  await person('n', 'Nate');
  await chipsIn('n');
  has(await html(), 'because you and a few others chose to help.');
});

test('the costs: every line, the total, and no first-year words once that line has gone', async () => {
  const markup = await html();
  has(markup, 'Hosting, photos and email', '£11', 'about £47 a month in the first year', 'about £30 after that', 'Worked out in December 2026.', 'so £4.68 of £4.99 reaches us.');
  const costs = runningCosts(new Date('2028-06-01'));
  const board = { count: 0, named: [], quiet: 0, summary: { line: '', showTotal: false, covered: false, fraction: 0 }, costs };
  const later = renderToStaticMarkup(createElement(SupportPage, { board, support: null, me: { name: 'Morgan', avatarUrl: null }, publishableKey: 'pk_test_x' }));
  has(later, 'cost about £30 a month');
  hasNot(later, 'first year', 'Admin and set-up');
});

// Everything the page hands to its components, which is more than reaches the browser.
const sent = (tree) => JSON.stringify(tree, (key, value) => (key === '_owner' || key === '_store' ? undefined : value));

test('no amount but your own is anywhere in what’s sent to the browser', async () => {
  // Amounts that appear nowhere else on the page.
  const theirs = [1234, 2345, 3456];
  for (const [i, amountPence] of theirs.entries()) {
    await person(`m${i}`, `Member${i}`);
    await chipsIn(`m${i}`, { amountPence });
  }
  await chipsIn('me', { amountPence: 4567 });
  for (const text of [sent(await page()), await html()]) {
    for (const pence of theirs) assert.ok(!text.includes(String(pence)) && !text.includes((pence / 100).toFixed(2)), `${pence} isn’t sent`);
  }
  // Theirs and this member's come to £112.67 after fees: £65.98 over, 41% of the bar.
  has(await html(), 'The other £65 goes on extras for the club.');
  assert.match(await html(), /"--to:40%"/);
  has(await html(), '£45.67');
  assert.doesNotMatch(await html(), /cus_|sub_|sk_test/);
});
