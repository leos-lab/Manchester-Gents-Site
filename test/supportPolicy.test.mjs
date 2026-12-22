// What the privacy policy says about payments (npm run test:unit). The app shows
// the same words, so none of them may point anyone to paying.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { privacyPolicy } from '../lib/consentContent.js';

const section = (id) => JSON.stringify(privacyPolicy.sections.find((each) => each.id === id).body);

test('says who takes card payments, and where', () => {
  assert.match(section('who-helps'), /Stripe \(card payments made on the website; it holds the card details, we never see them;/);
  assert.match(section('who-helps'), /Ireland, USA and other countries/);
});

test('says what is kept about payments, who sees it and what deleting an account does', () => {
  assert.match(section('what-we-keep'), /Payments on the website.*monthly amount.*badge.*email address/);
  assert.match(section('who-can-see-it'), /badge by your name.*unless you turn .* off.*never see how much/);
  assert.match(section('how-long'), /Records of payments made on the website","Six years, for tax\. Card details are never stored by us\./);
  assert.match(section('how-long'), /monthly payments on the website, they end first, and records of payments stay/);
  assert.match(section('cookies'), /payment window on the website.*Stripe’s own cookies.*prevent fraud/);
});

test('older app builds, which show plain paragraphs, get it too', () => {
  const text = privacyPolicy.paragraphs.join('\n');
  assert.match(text, /Stripe/);
  assert.match(text, /Six years, for tax/);
});

test('nothing in the policy points anyone to paying', () => {
  assert.doesNotMatch(JSON.stringify(privacyPolicy), /chip(s|ped|ping)? in|subscri|support(s|ing)? the club|support-the-club|supporter|donat/i);
});
