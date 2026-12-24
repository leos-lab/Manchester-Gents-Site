// What the club itself is told (reports, testers) goes out through Amazon SES,
// from an address of its own (npm run test:unit).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { load, mail, mailHosts, reset, setMailFails } from './helpers/site.mjs';

const SES = 'email-smtp.eu-west-2.amazonaws.com';
// Read when the first email is sent, so before any of the tests.
Object.assign(process.env, {
  NEXTAUTH_URL: 'https://www.manchestergents.com',
  EMAIL_FROM: 'Manchester Gents <info@manchestergents.com>',
  CLUB_SMTP_HOST: SES,
  CLUB_SMTP_PORT: '465',
  CLUB_SMTP_USER: 'club',
  CLUB_SMTP_PASS: 'p',
  CLUB_EMAIL_FROM: 'Manchester Gents <club@alerts.manchestergents.com>'
});
const { sendPasswordResetEmail, sendReportEmail, sendReportReminderEmail, sendTesterFeedbackEmail, sendTesterGoogleEmail } = await load('lib/email.js');
const tester = { name: 'Kit', email: 'kit@example.com' };

beforeEach(reset);

test('all four go through SES, from the alerts address, as their own tenant', async () => {
  await sendReportEmail({ what: 'a member' });
  await sendReportReminderEmail({ heading: 'Report waiting', waiting: 'One report is waiting.' });
  await sendTesterFeedbackEmail({ tester, body: 'It works.' });
  await sendTesterGoogleEmail({ tester, googleEmail: 'kit@gmail.com' });
  assert.deepEqual(mailHosts, [SES, SES, SES, SES]);
  for (const m of mail) {
    assert.equal(m.from, 'Manchester Gents <club@alerts.manchestergents.com>');
    assert.equal(m.headers['X-SES-TENANT'], 'mg-alerts');
    assert.equal(m.headers['X-SES-CONFIGURATION-SET'], 'mg-alerts');
  }
});

test('replying to a tester’s feedback still writes to the tester', async () => {
  await sendTesterFeedbackEmail({ tester, body: 'It works.' });
  assert.equal(mail[0].replyTo, 'kit@example.com');
});

test('a report isn’t lost if Amazon fails: the ordinary server sends it', async (t) => {
  t.mock.method(console, 'error', () => {});
  setMailFails(SES);
  const result = await sendReportEmail({ what: 'a member' });
  assert.equal(result.sent, true);
  assert.deepEqual(mailHosts, ['smtp.invalid']);
  assert.equal(mail[0].from, 'Manchester Gents <info@manchestergents.com>');
  assert.equal(mail[0].headers, undefined);
});

test('members’ emails stay on the ordinary server', async () => {
  await sendPasswordResetEmail({ to: 'kit@example.com', name: 'Kit', resetUrl: 'https://www.manchestergents.com/reset-password?token=x' });
  assert.deepEqual(mailHosts, ['smtp.invalid']);
});
