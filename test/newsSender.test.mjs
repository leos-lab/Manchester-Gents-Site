// News goes out through Amazon SES, from an address of its own, and everything
// else through the ordinary mail server (npm run test:unit).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { load, mail, mailHosts, reset } from './helpers/site.mjs';

const SES = 'email-smtp.eu-west-2.amazonaws.com';
// Read when the first email is sent, so before any of the tests.
Object.assign(process.env, {
  NEXTAUTH_URL: 'https://www.manchestergents.com',
  EMAIL_FROM: 'Manchester Gents <info@manchestergents.com>',
  NEWS_SMTP_HOST: SES,
  NEWS_SMTP_PORT: '465',
  NEWS_SMTP_USER: 'news',
  NEWS_SMTP_PASS: 'p',
  NEWS_EMAIL_FROM: 'Manchester Gents <events@news.manchestergents.com>'
});
const { sendAdminMessageEmail, sendPasswordResetEmail, sendRsvpReminderEmail } = await load('lib/email.js');

const to = 'kit@example.com';
const unsubscribeUrl = 'https://www.manchestergents.com/api/email/unsubscribe?t=x';
const news = () => sendAdminMessageEmail({ to, name: 'Kit', title: 'January Social', body: 'Tickets are out.', unsubscribeUrl });

beforeEach(reset);

test('news goes through SES, from the news address, as its own tenant', async () => {
  await news();
  assert.deepEqual(mailHosts, [SES]);
  assert.equal(mail[0].from, 'Manchester Gents <events@news.manchestergents.com>');
  assert.equal(mail[0].headers['X-SES-TENANT'], 'mg-news');
  assert.equal(mail[0].headers['X-SES-CONFIGURATION-SET'], 'mg-news');
});

test('news can still be turned off from the mail app', async () => {
  await news();
  assert.equal(mail[0].headers['List-Unsubscribe'], `<${unsubscribeUrl}>`);
  assert.equal(mail[0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
});

test('replies to news reach the club: the news address has no inbox', async () => {
  await news();
  assert.equal(mail[0].replyTo, 'hello@manchestergents.com');
});

test('“Are you coming?” is news too', async () => {
  await sendRsvpReminderEmail({ to, name: 'Kit', eventTitle: 'January Social', eventUrl: 'https://www.manchestergents.com/events/social', unsubscribeUrl });
  assert.deepEqual(mailHosts, [SES]);
});

test('account emails and ones about a night they’re going to stay on the ordinary server', async () => {
  await sendPasswordResetEmail({ to, name: 'Kit', resetUrl: 'https://www.manchestergents.com/reset-password?token=x' });
  await sendAdminMessageEmail({ to, name: 'Kit', title: 'Tonight', body: 'Doors at 7.' });
  assert.deepEqual(mailHosts, ['smtp.invalid', 'smtp.invalid']);
  for (const m of mail) {
    assert.equal(m.from, 'Manchester Gents <info@manchestergents.com>');
    assert.equal(m.headers, undefined);
  }
});
