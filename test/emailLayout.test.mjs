import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMemberEmail } from '../lib/emailLayout.js';

const base = {
  assetBase: 'https://manchestergents.com/',
  subject: 'Are you coming to Christmas Drinks?',
  preheader: 'Places are limited.',
  heading: 'Christmas Drinks',
  greeting: 'Hi James,',
  paragraphs: ['A quick reminder.', 'Places are limited.'],
  action: { label: 'Count me in', url: 'https://manchestergents.com/events/christmas' }
};

test('the logo comes from the site as PNG, never SVG', () => {
  const { html } = renderMemberEmail(base);
  assert.match(html, /src="https:\/\/manchestergents\.com\/images\/email\/wordmark\.png"/);
  assert.doesNotMatch(html, /\.svg/);
});

test('the button keeps its gold and padding on a table cell', () => {
  const { html } = renderMemberEmail(base);
  assert.match(html, /<td bgcolor="#ffd460"[^>]*padding:15px 30px[^>]*>\s*<a href="https:\/\/manchestergents\.com\/events\/christmas"/);
});

test('a night shows its date and venue, and no photo', () => {
  const night = { when: 'Saturday 27 December, from 7pm', where: 'The Edinburgh Castle, 17 Shudehill' };
  const withNight = renderMemberEmail({ ...base, night });
  assert.match(withNight.html, /Saturday 27 December, from 7pm<br>The Edinburgh Castle, 17 Shudehill/);
  assert.match(withNight.text, /^Christmas Drinks\n\nSaturday 27 December, from 7pm\nThe Edinburgh Castle, 17 Shudehill\n\nHi James,/);
  assert.equal(withNight.html.match(/<img /g).length, 1, 'only the logo');
  assert.doesNotMatch(renderMemberEmail(base).html, /Edinburgh Castle/);
});

test('member words are escaped in the HTML', () => {
  const { html } = renderMemberEmail({ ...base, greeting: 'Hi <b>Tom</b> & "co",', heading: 'Drinks <script>' });
  assert.match(html, /Hi &lt;b&gt;Tom&lt;\/b&gt; &amp; &quot;co&quot;,/);
  assert.doesNotMatch(html, /<script>/);
});

test('steps are numbered and their links are real links', () => {
  const { html, text } = renderMemberEmail({
    ...base,
    steps: [{ text: 'Install TestFlight.', link: { label: 'Get TestFlight', url: 'https://apps.apple.com/app/testflight/id899247664' } }, { text: 'Sign in.' }]
  });
  assert.match(html, /<a href="https:\/\/apps\.apple\.com\/app\/testflight\/id899247664"[^>]*>Get TestFlight<\/a>/);
  assert.match(text, /1\. Install TestFlight\. https:\/\/apps\.apple\.com\/app\/testflight\/id899247664\n2\. Sign in\./);
});

test('plain text has one blank line between blocks', () => {
  const { text } = renderMemberEmail({ ...base, unsubscribeUrl: 'https://manchestergents.com/api/email/unsubscribe?t=abc' });
  assert.doesNotMatch(text, /\n\n\n/);
  assert.match(text, /Places are limited\.\n\nCount me in: https:\/\/manchestergents\.com\/events\/christmas\n\n/);
  assert.match(text, /Turn them off: https:\/\/manchestergents\.com\/api\/email\/unsubscribe\?t=abc$/);
});

test('the unsubscribe footer only appears when there is a link', () => {
  assert.doesNotMatch(renderMemberEmail(base).html, /Turn them off/);
  assert.match(renderMemberEmail({ ...base, unsubscribeUrl: 'https://x.test/u' }).html, /href="https:\/\/x\.test\/u"[^>]*>Turn them off<\/a>/);
});
