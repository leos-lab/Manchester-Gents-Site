// Members' own emails (passwords, confirming an address, a night they're going
// to) go out through Amazon SES, from an address of their own (npm run test:unit).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { load, mail, mailHosts, reset, setMailFails } from './helpers/site.mjs';

const SES = 'email-smtp.eu-west-2.amazonaws.com';
// Read when the first email is sent, so before any of the tests.
Object.assign(process.env, {
  NEXTAUTH_URL: 'https://www.manchestergents.com',
  EMAIL_FROM: 'Manchester Gents <info@manchestergents.com>',
  ACCOUNT_SMTP_HOST: SES,
  ACCOUNT_SMTP_PORT: '465',
  ACCOUNT_SMTP_USER: 'account',
  ACCOUNT_SMTP_PASS: 'p',
  ACCOUNT_EMAIL_FROM: 'Manchester Gents <hello@account.manchestergents.com>'
});
const { sendAdminMessageEmail, sendBetaInviteEmail, sendPasswordResetEmail, sendReportEmail } = await load('lib/email.js');

const to = 'kit@example.com';
const resetPassword = () => sendPasswordResetEmail({ to, name: 'Kit', resetUrl: 'https://www.manchestergents.com/reset-password?token=x' });

beforeEach(reset);

test('they go through SES, from the account address, as their own tenant', async () => {
  await resetPassword();
  await sendAdminMessageEmail({ to, name: 'Kit', title: 'Tonight', body: 'Doors at 7.' });
  assert.deepEqual(mailHosts, [SES, SES]);
  for (const m of mail) {
    assert.equal(m.from, 'Manchester Gents <hello@account.manchestergents.com>');
    assert.equal(m.replyTo, 'hello@manchestergents.com');
    assert.equal(m.headers['X-SES-TENANT'], 'mg-account');
    assert.equal(m.headers['X-SES-CONFIGURATION-SET'], 'mg-account');
  }
});

test('beta invites do too', async () => {
  await sendBetaInviteEmail({ to, platform: 'IOS', iosAppUrl: 'https://testflight.apple.com/join/x' });
  assert.deepEqual(mailHosts, [SES]);
});

test('nobody is locked out if Amazon fails: the ordinary server sends it', async (t) => {
  t.mock.method(console, 'error', () => {});
  setMailFails(SES);
  assert.equal((await resetPassword()).sent, true);
  assert.deepEqual(mailHosts, ['smtp.invalid']);
  assert.equal(mail[0].from, 'Manchester Gents <info@manchestergents.com>');
  assert.equal(mail[0].headers, undefined);
});

test('news without a news server of its own stays on the ordinary one, never the account one', async () => {
  await sendAdminMessageEmail({ to, name: 'Kit', title: 'News', body: 'Hello', unsubscribeUrl: 'https://www.manchestergents.com/api/email/unsubscribe?t=x' });
  assert.deepEqual(mailHosts, ['smtp.invalid']);
});

test('nor does what the club is told', async () => {
  await sendReportEmail({ what: 'a member' });
  assert.deepEqual(mailHosts, ['smtp.invalid']);
});
