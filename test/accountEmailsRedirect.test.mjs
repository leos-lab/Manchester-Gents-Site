// EMAIL_REDIRECT_TO, for a test copy of the site, catches account emails too,
// except the ones someone asked for on that copy itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, mail, mailHosts } from './helpers/site.mjs';

test('a password reset goes to the test inbox, a beta invite to the member', async () => {
  Object.assign(process.env, { NEXTAUTH_URL: 'https://dev.manchestergents.com', EMAIL_REDIRECT_TO: 'inbox@example.com', ACCOUNT_SMTP_HOST: 'ses.invalid', ACCOUNT_SMTP_PORT: '465', ACCOUNT_SMTP_USER: 'a', ACCOUNT_SMTP_PASS: 'p', ACCOUNT_EMAIL_FROM: 'Gents <hello@account.example.com>' });
  const { sendBetaInviteEmail, sendPasswordResetEmail } = await load('lib/email.js');
  await sendPasswordResetEmail({ to: 'kit@example.com', name: 'Kit', resetUrl: 'https://dev.manchestergents.com/reset-password?token=x' });
  await sendBetaInviteEmail({ to: 'kit@example.com', platform: 'IOS', iosAppUrl: 'https://testflight.apple.com/join/x' });
  assert.deepEqual(mailHosts, ['ses.invalid', 'ses.invalid']);
  assert.deepEqual(mail.map((m) => m.to), ['inbox@example.com', 'kit@example.com']);
});
