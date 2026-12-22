// The two ways to /support-the-club (npm run test:unit): the member's menu and
// their profile. Nowhere else mentions it. The database and sign-in are the
// stand-ins from helpers/site.mjs.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire, register } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cookie, db, load, reset } from './helpers/site.mjs';

// Static rendering can't click. So NavBar gets a React whose menu starts open,
// and SupporterPanel one whose state this file keeps between renders.
const REACT = pathToFileURL(createRequire(import.meta.url).resolve('react')).href;
const stand = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const openMenu = stand(`
  import React from ${JSON.stringify(REACT)};
  export const { Suspense, useEffect, useMemo, useRef } = React;
  export const useState = (start) => React.useState(start === false ? true : start);
`);
const keptState = stand(`
  import React from ${JSON.stringify(REACT)};
  const kept = (start) => {
    // Only while a test is clicking through; otherwise React's own.
    if (!globalThis.__panel) return React.useState(start);
    const { cells, at } = globalThis.__panel;
    const i = (globalThis.__panel.at = at + 1) - 1;
    if (!(i in cells)) cells[i] = start;
    return [cells[i], (next) => (cells[i] = next)];
  };
  export const useState = kept;
  export const useRef = (start) => kept({ current: start })[0];
  export const useEffect = (...args) => globalThis.__panel || React.useEffect(...args);
`);
// The profile's photo tools, which plain Node can't import.
const picture = stand('export default () => null;');
// The real lib/auth.js builds its sign-in with this, which only a bundler
// imports cleanly.
const credentials = stand('export default (options) => options;');
const router = stand('export const useRouter = () => ({ refresh: () => (globalThis.__panel.refreshed += 1) });');
register(
  stand(`
    export async function resolve(specifier, context, next) {
      const from = context.parentURL || '';
      if (specifier === 'next-auth/providers/credentials') return { url: ${JSON.stringify(credentials)}, shortCircuit: true };
      if (specifier === 'next/image' || specifier.startsWith('react-easy-crop')) return { url: ${JSON.stringify(picture)}, shortCircuit: true };
      if (specifier === 'react' && from.endsWith('/components/NavBar.js')) return { url: ${JSON.stringify(openMenu)}, shortCircuit: true };
      if (from.endsWith('/components/support/SupporterPanel.js')) {
        if (specifier === 'react') return { url: ${JSON.stringify(keptState)}, shortCircuit: true };
        if (specifier === 'next/navigation') return { url: ${JSON.stringify(router)}, shortCircuit: true };
      }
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
const { default: SupporterPanel } = await load('components/support/SupporterPanel.js');
const { authOptions } = await load('lib/auth.js?real');

const JAN = new Date('2027-01-14T00:00:00Z');
const FEB = new Date('2027-02-14T00:00:00Z');

beforeEach(async () => {
  globalThis.__panel = null;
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
  for (const text of ['Your next payment of £4.99 is on 14 February.', 'Change amount', 'Your badge on the website, and your name on the thank-you list.']) {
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

// The panel, clicked through: `screen()` renders it, `press` uses what's there.
function panel(support) {
  globalThis.__panel = { cells: [], at: 0, refreshed: 0 };
  const props = { support, name: 'Mo', avatarUrl: null, inSection: true };
  const all = (node) => (Array.isArray(node) ? node.flatMap(all) : node?.props ? [node, ...all(node.props.children)] : []);
  const screen = () => {
    globalThis.__panel.at = 0;
    return SupporterPanel(props);
  };
  const find = (test) => all(screen()).find(test);
  return {
    props,
    screen,
    form: () => find((el) => el.type === 'form'),
    button: (label) => find((el) => el.props.onClick && el.props.children === label)
  };
}

test('their support is ending when they save an amount: the form closes, and stays closed if they change their mind', async (t) => {
  const active = { state: 'active', amountPence: 499, since: JAN.toISOString(), nextPayment: FEB.toISOString(), endsAt: null, shown: true };
  const view = panel(active);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Your support is ending.', code: 'ending' }, { status: 409 }));
  view.button('Change amount').props.onClick();
  view.form().props.onSubmit({ preventDefault() {} });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(globalThis.__panel.refreshed, 1);

  // The refreshed page.
  view.props.support = { ...active, state: 'ending', nextPayment: null, endsAt: FEB.toISOString() };
  globalThis.fetch.mock.mockImplementation(async () => Response.json({ support: active }));
  view.button('Change your mind').props.onClick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(view.button('Change amount'));
  assert.equal(view.form(), undefined);
});

test('the profile: it turns out they’re not a supporter. One line says so, with the keyboard on it, and nothing takes it away', async (t) => {
  const active = { state: 'active', amountPence: 499, since: JAN.toISOString(), nextPayment: FEB.toISOString(), endsAt: null, shown: true };
  const none = () => Response.json({ error: 'You’re not a supporter at the moment.', code: 'not_supporter' }, { status: 409 });
  const press = {
    'managing': (view) => view.button('Manage or cancel').props.onClick(),
    'changing the amount': (view) => {
      view.button('Change amount').props.onClick();
      view.form().props.onSubmit({ preventDefault() {} });
    }
  };
  // Refused, or the change itself found that it had ended.
  for (const [what, act] of Object.entries(press)) {
    for (const answer of [none, () => Response.json({ support: null, url: '#' })]) {
      if (what === 'managing' && answer !== none) continue;
      const view = panel(active);
      t.mock.method(globalThis, 'fetch', async () => answer());
      act(view);
      await new Promise((resolve) => setImmediate(resolve));
      const line = view.screen();
      assert.equal(line.props.children, 'You’re not a supporter at the moment.', what);
      let focused = 0;
      line.props.ref({ focus: () => (focused += 1) });
      line.props.ref(null);
      assert.deepEqual([focused, line.props.tabIndex], [1, -1], what);
      assert.equal(view.screen().props.ref, line.props.ref, 'the same each time, so it only takes the keyboard once');
      assert.equal(globalThis.__panel.refreshed, 0, what);
    }
  }
  // On the support page the rest of the page changes too.
  const view = panel(active);
  view.props.inSection = false;
  t.mock.method(globalThis, 'fetch', async () => none());
  press.managing(view);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(globalThis.__panel.refreshed, 1);
});

const source = (dir) =>
  readdirSync(new URL(`../${dir}/`, import.meta.url), { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .map((file) => `${dir}/${file}`);

test('the sitemap, footer, home page and public pages don’t mention it', () => {
  const mentions = [...source('app'), ...source('components')].filter((path) =>
    /support-the-club|Support the club|SupportSection/.test(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'))
  );
  // The page itself and its parts, and the two places for signed-in members.
  const allowed = /^(app\/support-the-club\/|components\/support\/|components\/NavBar\.js$|components\/profile\/SupportSection\.js$|app\/profile\/page\.js$)/;
  assert.deepEqual(mentions.filter((path) => !allowed.test(path)), []);
});
