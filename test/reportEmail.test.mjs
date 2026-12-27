// Every report is emailed to the club: from the website's own route, and for
// chat messages when the chat server asks (npm run test:unit).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, appToken, call, db, load, mail, reset, setMailFails } from './helpers/site.mjs';

const report = (await load('app/api/v1/reports/route.js')).POST;
const fromChat = (await load('app/api/internal/report-email/route.js')).POST;
const { UNDER_18 } = await load('lib/reportReasons.js');

const SECRET = 'shared-secret';
let kit;
const send = async (body, user = kit) => call(report, { body, token: await appToken(user) });
const ask = (body, secret = SECRET) =>
  fromChat(new Request('https://x/api/internal/report-email', { method: 'POST', headers: secret ? { authorization: `Bearer ${secret}` } : {}, body: JSON.stringify(body) }));

beforeEach(async () => {
  reset();
  Object.assign(process.env, { MCR_BASE_URL: 'https://www.manchestergents.com', LINK_PREVIEW_SECRET: SECRET });
  delete process.env.REPORTS_EMAIL;
  const rows = [];
  db.contentReport = { findMany: async () => [], upsert: async ({ create }) => (rows.push(create), create) };
  kit = await db.user.create({ data: { id: 'kit', firstName: 'Kit', lastName: 'Marlow', email: 'kit@example.com', emailVerifiedAt: new Date(), betaApprovedAt: new Date() } });
  await db.user.create({ data: { id: 'sam', firstName: 'Sam', lastName: 'Pike', email: 'sam@example.com', emailVerifiedAt: new Date() } });
});

test('a member report: one email to the club, with the reason, and neither names nor the note', async () => {
  assert.equal((await send({ kind: 'member', targetId: 'sam', reason: 'Harassment or bullying: at the bar' })).status, 200);
  assert.equal(alerts.length, 1, 'and the notification');
  assert.equal(alerts[0].urgent, true, 'as a priority');
  assert.equal(mail.length, 1);
  const [{ to, subject, text, html }] = mail;
  assert.equal(to, 'reports@manchestergents.com');
  assert.equal(subject, 'New report: a member');
  assert.match(text, /Harassment or bullying/);
  assert.match(text, /They added a note\./);
  assert.equal(alerts[0].body, 'Someone reported a member: Harassment or bullying. They added a note.');
  assert.doesNotMatch(text + html + JSON.stringify(alerts), /at the bar/, 'that’s only on the reports page');
  assert.match(text, /\/admin\/chat-reports|\/go\//);
  assert.doesNotMatch(text + html, /Kit|Marlow|Sam|Pike|example\.com/);
});

test('under 18 is marked urgent; the address is a setting; a test copy says so', async () => {
  process.env.REPORTS_EMAIL = 'someone@example.org';
  process.env.MCR_BASE_URL = 'https://uat.manchestergents.com';
  // A member with no photo: nothing to lock (test/lockedPictures.test.mjs has the rest).
  await send({ kind: 'member', targetId: 'sam', reason: UNDER_18 });
  assert.equal(mail[0].to, 'someone@example.org');
  assert.equal(mail[0].subject, '[UAT test site] Urgent: someone may be under 18');
  assert.match(mail[0].text, /call 999/);
});

test('no note: nothing says there is one', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: 'Spam or scam' });
  assert.equal(alerts[0].body, 'Someone reported a member: Spam or scam.');
  assert.match(mail[0].text, /Spam or scam/);
  assert.doesNotMatch(mail[0].text + mail[0].html, /note/i);
});

test('a reason that isn’t on the list, from an older app, isn’t shown', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: 'Sam was rude to me at the bar' });
  assert.equal(alerts[0].body, 'Someone reported a member.');
  assert.doesNotMatch(mail[0].text + mail[0].html, /rude|bar|Reason/);
});

test('someone may be under 18, about a member with no photo: the note stays off that one too', async () => {
  await send({ kind: 'member', targetId: 'sam', reason: `${UNDER_18}: told me they’re 16` });
  assert.equal(alerts[0].body, `Someone reported a member: ${UNDER_18}. They added a note.`);
  assert.match(mail[0].text, /call 999/);
  assert.match(mail[0].text, /They added a note\./);
  assert.doesNotMatch(mail[0].text + mail[0].html, /told me/);
});

test('test members email nobody, and a failed email doesn’t fail the report', async (t) => {
  await db.user.update({ where: { id: 'kit' }, data: { isTest: true } });
  assert.equal((await send({ kind: 'member', targetId: 'sam' })).status, 200);
  assert.equal(mail.length, 0);
  await db.user.update({ where: { id: 'kit' }, data: { isTest: false } });
  t.mock.method(console, 'error', () => {});
  setMailFails(true);
  assert.equal((await send({ kind: 'member', targetId: 'sam' })).status, 200);
});

test('chat: only the chat server can ask, and only about a saved report', async () => {
  assert.equal((await ask({ messageId: 'm1', reporterId: 'kit' }, null)).status, 401);
  assert.equal((await ask({ messageId: 'm1', reporterId: 'kit' }, 'wrong')).status, 401);
  assert.equal((await ask({ messageId: 'm1' })).status, 400);
  db.chatReport.findUnique = async () => null;
  assert.equal((await ask({ messageId: 'm1', reporterId: 'kit' })).status, 404);
  delete process.env.LINK_PREVIEW_SECRET;
  assert.equal((await ask({ messageId: 'm1', reporterId: 'kit' })).status, 503);
  assert.equal(mail.length, 0);
});

test('chat: a message, a photo, and a locked photo whose note stays off email', async () => {
  const saved = (reason, imageUrl) => { db.chatReport.findUnique = async () => ({ reason, message: { imageUrl, body: 'something private' } }); };
  saved('Spam or scam: sent me ten links', null);
  assert.equal((await ask({ messageId: 'm1', reporterId: 'kit' })).status, 200);
  saved('Someone’s privacy', 'pinstripe:ph1');
  await ask({ messageId: 'm1', reporterId: 'kit' });
  saved(`${UNDER_18}: looks about 15`, 'pinstripe:ph1');
  await ask({ messageId: 'm1', reporterId: 'kit' });
  assert.deepEqual(mail.map((m) => m.subject), ['New report: a chat message', 'New report: a photo in a chat', 'Urgent: a photo has been locked']);
  assert.match(mail[0].text, /They added a note\./);
  assert.doesNotMatch(mail[1].text + mail[2].text, /note\./, 'there wasn’t one, or it’s about a locked photo');
  assert.match(mail[2].text, /Don’t try to find or open it/);
  assert.doesNotMatch(mail.map((m) => m.text + m.html).join(' '), /something private|sent me ten links|looks about 15|pinstripe:/);
});

test('a chat report that has what the same member said before: only what they say now', async () => {
  const saying = async (reason, imageUrl = null) => {
    mail.length = 0;
    db.chatReport = { findUnique: async () => ({ reason, message: { imageUrl } }) };
    assert.equal((await ask({ messageId: 'm1', reporterId: 'kit' })).status, 200);
    return mail[0].text;
  };
  const spam = await saying('Spam or scam. Reported before that: Sexual or explicit content');
  assert.match(spam, /Spam or scam/);
  assert.doesNotMatch(spam, /Sexual|before that|added a note/);
  for (const photo of [null, 'pinstripe:x']) assert.doesNotMatch(await saying(`${UNDER_18}. Reported before that: Hate or abuse: the badge`, photo), /Hate|badge|added a note/);
  assert.match(await saying(`${UNDER_18}: looks 15. Reported before that: Hate or abuse`), /added a note/);
  // Under 18 stays first, whatever they say next.
  const next = await saying(`${UNDER_18}: looks 15. Reported after that: Someone’s privacy`, 'pinstripe:x');
  assert.match(next, /Someone’s privacy/);
  assert.doesNotMatch(next, /under 18|looks 15|added a note/);
});
