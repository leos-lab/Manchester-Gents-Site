// The ways to /support-the-club (npm run test:unit): the member's menu and
// their profile, the home page's invitation (supportHome.test.mjs) and the end
// of the "what's new" story (story.test.mjs). Nowhere
// else mentions it. The database and sign-in are the
// stand-ins from helpers/site.mjs. The panel is clicked through in
// supportCancelStep.test.mjs.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire, register } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cookie, db, load, reset } from './helpers/site.mjs';

// Static rendering can't click, so NavBar gets a React whose menu starts open.
const REACT = pathToFileURL(createRequire(import.meta.url).resolve('react')).href;
const stand = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const openMenu = stand(`
  import React from ${JSON.stringify(REACT)};
  export const { Suspense, useEffect, useMemo, useRef } = React;
  export const useState = (start) => React.useState(start === false ? true : start);
`);
// The profile's photo tools, which plain Node can't import.
const picture = stand('export default () => null;');
// The real lib/auth.js builds its sign-in with this, which only a bundler
// imports cleanly.
const credentials = stand('export default (options) => options;');
register(
  stand(`
    export async function resolve(specifier, context, next) {
      const from = context.parentURL || '';
      if (specifier === 'next-auth/providers/credentials') return { url: ${JSON.stringify(credentials)}, shortCircuit: true };
      if (specifier === 'next/image' || specifier.startsWith('react-easy-crop')) return { url: ${JSON.stringify(picture)}, shortCircuit: true };
      if (specifier === 'react' && from.endsWith('/components/NavBar.js')) return { url: ${JSON.stringify(openMenu)}, shortCircuit: true };
      return next(specifier, context);
    }`),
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

const { default: NavBar } = await load('components/NavBar.js');
const { default: ProfilePage } = await load('app/profile/page.js');
const { authOptions } = await load('lib/auth.js?real');

const JAN = new Date('2027-01-14T00:00:00Z');
const FEB = new Date('2027-02-14T00:00:00Z');

beforeEach(async () => {
  reset();
  Object.assign(process.env, SETTINGS);
  await db.user.create({ data: { id: 'me', firstName: 'Morgan', preferredName: 'Mo', instagramHandle: 'morgan', email: 'morgan@example.com' } });
  cookie.session = { user: { id: 'me', firstName: 'Morgan', role: 'MEMBER', emailVerified: true } };
});

const render = (element) => renderToStaticMarkup(element).replaceAll('&#x27;', '’');
const links = (markup) => [...markup.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g)].map(([, href, words]) => `${words} → ${href}`);

test('the session says whether supporting is switched on', async () => {
  const session = () => authOptions.callbacks.session({ session: { user: {} }, token: { id: 'me', sessionVersion: '1' } });
  assert.equal((await session()).supportOpen, true);
  delete process.env.STRIPE_PRODUCT_ID;
  assert.equal((await session()).supportOpen, false);
});

test('the menu has “Support the club” under “Profile and settings” only when support is on, and never signed out', () => {
  const menu = () => links(render(createElement(NavBar)));
  const HERE = 'Support the club → /support-the-club';
  cookie.session.supportOpen = true;
  const on = menu();
  assert.equal(on[on.indexOf('Profile and settings → /profile') + 1], HERE);
  assert.equal(on.filter((link) => link === HERE).length, 1);

  cookie.session.supportOpen = false;
  assert.ok(menu().includes('Profile and settings → /profile'));
  assert.ok(!menu().includes(HERE));

  cookie.session = null;
  assert.ok(menu().includes('Join the club → /register'), 'the signed-out menu is open');
  assert.ok(!menu().includes(HERE));
});

const profile = async () => render(await ProfilePage({ searchParams: Promise.resolve({}) }));
const sectionOf = (markup) => markup.match(/<section id="supporting".*?(?=<section id="account")/s)?.[0];
const chipsIn = (extra) =>
  db.supporter.create({ data: { userId: 'me', stripeCustomerId: 'cus_me', status: 'active', amountPence: 499, since: JAN, paidUntil: FEB, ...extra } });

test('the profile: not a supporter, one line and a link, directly above “Your account”', async () => {
  const markup = await profile();
  const section = sectionOf(markup);
  assert.match(section, /<h2[^>]*>Supporting the club<\/h2>/);
  assert.ok(section.includes('It’s optional, and nothing changes if you’d rather not.'));
  assert.deepEqual(links(section), ['Support the club → /support-the-club']);
  assert.equal(section.match(/<section/g).length, 1, 'nothing comes between it and “Your account”');
  assert.ok(markup.indexOf('id="community-terms"') < markup.indexOf('id="supporting"'));
});

test('the profile: a supporter sees the panel, with the name other members see', async () => {
  await chipsIn();
  const section = sectionOf(await profile());
  assert.match(section, /<h3[^>]*>You’re a supporter\.<\/h3>/);
  for (const text of ['Your next payment of £4.99 is on 14 February.', 'Change amount', 'Card and payments', 'Cancel my support', 'Your badge on the website, and your name on the thank-you list.']) {
    assert.ok(section.includes(text), text);
  }
  assert.match(section, />Mo<\/span>/);
  assert.ok(!section.includes('It’s optional'));
});

test('the profile: once their support has ended, the line is back', async () => {
  await chipsIn({ status: 'canceled' });
  assert.ok(sectionOf(await profile()).includes('It’s optional'));
});

test('the profile: support off, nothing at all, and no supporter is read', async (t) => {
  await chipsIn();
  const read = t.mock.method(db.supporter, 'findUnique');
  delete process.env.STRIPE_PRODUCT_ID;
  const markup = await profile();
  assert.ok(markup.includes('id="account"'));
  assert.doesNotMatch(markup, /supporting|supporter|Support the club/i);
  assert.equal(read.mock.callCount(), 0);
});

const source = (dir) =>
  readdirSync(new URL(`../${dir}/`, import.meta.url), { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .map((file) => `${dir}/${file}`);

test('the sitemap, footer and public pages don’t mention it', () => {
  const mentions = [...source('app'), ...source('components')].filter((path) =>
    /support-the-club|Support the club|SupportSection/.test(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'))
  );
  // The page itself and its parts, and the places for signed-in members.
  const allowed = /^(app\/support-the-club\/|components\/support\/|components\/NavBar\.js$|components\/home\/SupportInvite\.js$|components\/story\/Story\.js$|components\/profile\/SupportSection\.js$|app\/profile\/page\.js$)/;
  assert.deepEqual(mentions.filter((path) => !allowed.test(path)), []);
});
