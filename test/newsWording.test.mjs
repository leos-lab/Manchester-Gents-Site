// News is off until a member says yes, so nothing at sign-up may say it's
// coming, and the privacy policy names who delivers it (npm run test:unit).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './helpers/site.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('signing up doesn’t promise news, on the website or in the app', () => {
  for (const path of ['components/AuthForm.js', 'mobile/app/register.js']) {
    const said = read(path).match(/We’ll email you about [^.]*\./g);
    assert.deepEqual(said, ['We’ll email you about your account and the nights you’re going to.'], path);
  }
});

test('the privacy policy names both email services', async () => {
  const { privacyPolicyFor } = await load('lib/consentContent.js');
  const text = JSON.stringify(privacyPolicyFor({}));
  assert.match(text, /MXroute \(our email inboxes, and email delivery when Amazon’s isn’t working; Finland\)/);
  assert.match(text, /Amazon Web Services \(email delivery; UK\)/);
});
