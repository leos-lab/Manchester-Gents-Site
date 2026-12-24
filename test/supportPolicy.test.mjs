// What the privacy policy and /delete-account say about payments (npm run
// test:unit). The app shows the policy's words and the app stores link to
// /delete-account, so neither may point anyone to paying.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { db, load } from './helpers/site.mjs';
import { privacyPolicyFor } from '../lib/consentContent.js';

const POINTS_TO_PAYING = /chip(s|ped|ping)? in|subscri|support(s|ing)? the club|support-the-club|supporter|donat/i;
// With the apps' counting on, the policy has all its words.
const privacyPolicy = privacyPolicyFor({ apps: true });
const section = (id) => JSON.stringify(privacyPolicy.sections.find((each) => each.id === id).body);

test('says who takes card payments, and where', () => {
  assert.match(section('who-helps'), /Stripe \(card payments made on the website; it holds the card details, we never see them;/);
  assert.match(section('who-helps'), /Ireland, USA and other countries/);
});

test('says what is kept about payments, who sees it and what deleting an account does', () => {
  assert.match(section('what-we-keep'), /Payments on the website.*monthly amount.*badge.*email address/);
  assert.match(section('who-can-see-it'), /badge by your name.*unless you turn .* off\. We never show them how much you pay\./);
  assert.match(section('how-long'), /Records of payments made on the website","Six years, for tax\. Card details are never stored by us\./);
  assert.match(section('how-long'), /any monthly payment ends first, and records of your payments stay at Stripe for six years, with your email address/);
  assert.match(section('how-long'), /only opened the payment window and never paid, your record at Stripe is deleted with your account/);
  assert.match(section('who-helps'), /only to run the club, apart from Stripe’s own uses/);
  assert.match(section('who-helps'), /improve and develop its products and services/);
  assert.match(section('cookies'), /payment window on the website.*Stripe’s own cookies.*prevent fraud/);
});

test('older app builds, which show plain paragraphs, get it too', () => {
  const text = privacyPolicy.paragraphs.join('\n');
  assert.match(text, /Stripe/);
  assert.match(text, /Six years, for tax/);
});

test('nothing in the policy points anyone to paying', () => {
  assert.doesNotMatch(JSON.stringify(privacyPolicy), POINTS_TO_PAYING);
});

test('/delete-account says what stays at Stripe, and points nobody to paying', async () => {
  db.event = { findFirst: async () => null, findMany: async () => [] };
  const DeleteAccount = (await load('app/delete-account/page.js')).default;
  const page = renderToStaticMarkup(await DeleteAccount());
  const kept = page.slice(page.indexOf('id="kept"'));
  assert.match(kept, /Monthly payments made on the website end when you delete your account/);
  assert.match(kept, /Records of payments you’ve made stay at Stripe, which takes them, for six years for tax\. Those include your email address/);
  assert.doesNotMatch(page, POINTS_TO_PAYING);
});
