// EMAIL_REDIRECT_TO, for a test copy of the site, catches news as well.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, mail, mailHosts } from './helpers/site.mjs';

test('news goes to the test inbox, not the member', async () => {
  Object.assign(process.env, { NEXTAUTH_URL: 'https://dev.manchestergents.com', EMAIL_REDIRECT_TO: 'inbox@example.com', NEWS_SMTP_HOST: 'ses.invalid', NEWS_SMTP_PORT: '465', NEWS_SMTP_USER: 'n', NEWS_SMTP_PASS: 'p', NEWS_EMAIL_FROM: 'Gents <events@news.example.com>' });
  const { sendAdminMessageEmail } = await load('lib/email.js');
  await sendAdminMessageEmail({ to: 'kit@example.com', name: 'Kit', title: 'News', body: 'Hello', unsubscribeUrl: 'https://dev.manchestergents.com/api/email/unsubscribe?t=x' });
  assert.deepEqual(mailHosts, ['ses.invalid']);
  assert.equal(mail[0].to, 'inbox@example.com');
  assert.match(mail[0].subject, /^\[for kit@example\.com\]/);
});
