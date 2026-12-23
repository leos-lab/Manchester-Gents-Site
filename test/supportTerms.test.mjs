// What someone agrees to (npm run test:unit): the facts by both pay buttons and
// the full terms have everything the subscription rules of 1 January 2027 ask
// for (docs/superpowers/specs/2026-12-23-support-2027-rules-design.md).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { db, load, reset, stripe } from './helpers/site.mjs';

const SETTINGS = { NEXTAUTH_URL: 'http://localhost:3000', STRIPE_SECRET_KEY: 'sk_test_madeup', STRIPE_PUBLISHABLE_KEY: 'pk_test_madeup', STRIPE_WEBHOOK_SECRET: 'whsec_madeup', STRIPE_PRODUCT_ID: 'prod_madeup' };
Object.assign(process.env, SETTINGS);

const { fullTerms, keyFacts, payNote, termsAmount, termsPath } = await load('lib/support/terms.js');
const { inFirstDays, lastRefundDay, dayBefore } = await load('lib/support/rules.js');
const { default: SupportOffer } = await load('components/support/SupportOffer.js');
const { default: TermsPage, metadata } = await load('app/support-the-club/terms/page.js');

beforeEach(() => {
  reset();
  Object.assign(process.env, SETTINGS);
  db.event = { findMany: async () => [], findFirst: async () => null };
});

const words = (markup) => markup.replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', '’').replace(/\s+/g, ' ');

// Annex A of the guidance, for a monthly payment with no trial.
const NEEDED = {
  'the amount, and how often': /£7\.50 today, then £7\.50 every month/,
  'it goes on until stopped': /by itself/i,
  'no minimum time': /no minimum time/,
  'the least they can pay in all': /least you can pay in all is £7\.50/,
  'how to stop': /“Cancel my support”/,
  'an address to stop by': /billing@manchestergents\.com/,
  'the notice needed': /no notice/,
  'when reminders come': /every six months, 3 to 10 days before/,
  'the 14 days': /first 14 days.*refund you in full/i,
  'where the rest is': /full terms/
};

test('the facts by our button and Stripe’s: everything the rules ask for', () => {
  const facts = keyFacts(750).map((fact) => fact.join(': ')).join(' ');
  const note = payNote(750, 'https://x.test/terms');
  for (const [what, wanted] of Object.entries(NEEDED)) {
    assert.match(facts, wanted, `ours: ${what}`);
    assert.match(note, wanted, `Stripe’s: ${what}`);
  }
  assert.match(facts, /card, Apple Pay or Google Pay/);
  assert.match(note, /\[Read the full terms\]\(https:\/\/x\.test\/terms\)$/);
  // Stripe refuses more than 1,200 characters.
  assert.ok(payNote(9999, `https://${'x'.repeat(60)}.test/support-the-club/terms?amount=9999`).length < 1200);
});

test('no amount chosen yet: no amount claimed', () => {
  assert.doesNotMatch(JSON.stringify(keyFacts(null)), /£|null|NaN|undefined/);
  assert.equal(termsPath(null), '/support-the-club/terms');
});

test('on the page: together, all of it above the button, with the terms one press away', () => {
  const markup = renderToStaticMarkup(createElement(SupportOffer, { publishableKey: 'pk_test_x' }));
  const text = words(markup);
  let at = -1;
  for (const part of ['What you’re agreeing to', ...keyFacts(499).flat(), 'Read the full terms', 'Chip in £4.99 a month', 'Or choose another amount']) {
    const found = text.indexOf(part, at);
    assert.ok(found > at, `“${part}”, in its place`);
    at = found;
  }
  assert.match(markup, /<a [^>]*href="\/support-the-club\/terms"/);
  assert.doesNotMatch(markup, /<details|donat/i);
});

test('the facts stay between the amounts and the button when those are open', async () => {
  const source = await readFile(new URL('../components/support/SupportOffer.js', import.meta.url), 'utf8');
  const [amounts, facts, button] = ['<AmountPicker', 'keyFacts(amount)', '<Button ref={button}'].map((part) => source.indexOf(part));
  assert.ok(amounts > 0 && amounts < facts && facts < button);
});

test('the full terms: everything the rules ask for, for the amount chosen', async () => {
  const markup = renderToStaticMarkup(await TermsPage({ searchParams: Promise.resolve({ amount: '1000' }) }));
  const text = words(markup);
  for (const wanted of [
    'PinstripeHQ Ltd', 'company number 17553242', '12 Costhorpe Villas, Worksop, S81 9QS', 'billing@manchestergents.com',
    '£10 when you join, then £10 every month', 'no other charges', 'Cancel my support', '14 days after the day you join', 'we refund everything you’ve paid',
    'within five working days', 'dispute scheme', 'Consumer Rights Act 2015', 'reasonable care and skill'
  ]) assert.ok(text.includes(wanted), wanted);
  assert.doesNotMatch(text, /£4\.99|undefined|null/);
  for (const { id, title } of fullTerms(1000)) assert.ok(markup.includes(`id="${id}"`) && text.includes(title), title);
  assert.equal(metadata.robots.index, false);
  assert.equal(stripe.calls.length, 0);
});

test('the terms’ address: only an amount we take', async () => {
  assert.equal(termsPath(499), '/support-the-club/terms');
  assert.equal(termsPath(750), '/support-the-club/terms?amount=750');
  assert.equal(termsAmount('750'), 750);
  for (const asked of [undefined, '', '199', '10001', '7.5', '-750', ['750', '800'], '<b>', '1e3']) assert.equal(termsAmount(asked), 499, `${asked}`);
});

test('support off: no terms page', async () => {
  delete process.env.STRIPE_PRODUCT_ID;
  await assert.rejects(TermsPage({ searchParams: Promise.resolve({}) }), /not found/);
});

test('the first 14 days: joining on 1 January, to the end of the 15th, in London', () => {
  const joined = '2027-01-01T09:00:00Z';
  assert.equal(inFirstDays(joined, '2027-01-01T09:00:00Z'), true);
  assert.equal(inFirstDays(joined, '2027-01-15T23:59:59Z'), true);
  assert.equal(inFirstDays(joined, '2027-01-16T00:00:00Z'), false);
  assert.equal(lastRefundDay(joined).toISOString(), '2027-01-15T12:00:00.000Z');
  // 00:30 on 1 July here is still June in UTC, and the clocks change on the way.
  assert.equal(inFirstDays('2027-06-30T23:30:00Z', '2027-07-15T22:59:59Z'), true);
  assert.equal(inFirstDays('2027-06-30T23:30:00Z', '2027-07-15T23:00:00Z'), false);
  assert.equal(inFirstDays('2027-03-20T12:00:00Z', '2027-04-03T22:59:59Z'), true);
  assert.equal(inFirstDays('2027-03-20T12:00:00Z', '2027-04-03T23:00:00Z'), false);
  assert.equal(dayBefore('2027-03-28T23:30:00Z').toISOString().slice(0, 10), '2027-03-28', 'due on the 29th here');
});
