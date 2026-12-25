// Reports nobody has dealt with: a notification and an email 12, 6, 2 and 1
// hours before the 24 hours members are told (npm run test:unit).
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { alerts, db, load, mail, reset, setMailFails } from './helpers/site.mjs';

const { reminderDue, remindAboutReports } = await load('lib/reportReminders.js');
const { POST } = await load('app/api/internal/report-reminders/route.js');
const { UNDER_18 } = await load('lib/reportReasons.js');
const table = db.chatReport;

const HOUR = 3600_000;
const NOW = new Date('2026-12-24T12:00:00Z');
const made = (hoursAgo) => new Date(NOW - hoursAgo * HOUR);
const at = (hoursAfterReport) => new Date(+NOW + hoursAfterReport * HOUR);
const kit = { isTest: false };
let content;

const chat = (data) => table.create({ data: { messageId: 'm1', reporterId: 'kit', reporter: kit, reason: null, remindedHours: null, message: { imageUrl: null, body: 'something private' }, createdAt: NOW, ...data } });

beforeEach(() => {
  reset();
  Object.assign(process.env, { MCR_BASE_URL: 'https://www.manchestergents.com', LINK_PREVIEW_SECRET: 's' });
  delete process.env.REPORTS_EMAIL;
  delete process.env.MAINTENANCE_MODE;
  // The same stand-in table for the website's own reports.
  content = [];
  db.contentReport = {
    findMany: async ({ where }) => content.filter((r) => r.status === where.status && r.createdAt <= where.createdAt.lte && where.OR.some((each) => (each.reporterId === null ? !r.reporter && !r.againBy : each.againBy ? r.againBy?.isTest === each.againBy.isTest : r.reporter?.isTest === each.reporter.isTest))),
    updateMany: async ({ where, data }) => {
      const row = content.find((r) => r.id === where.id && r.status === 'OPEN' && (r.remindedHours == null || r.remindedHours > data.remindedHours));
      if (row) Object.assign(row, data);
      return { count: row ? 1 : 0 };
    }
  };
});

test('which reminder is due, by how long is left', () => {
  const due = (hoursAgo) => reminderDue(made(hoursAgo), NOW);
  assert.equal(due(1), null);
  assert.equal(due(11.9), null);
  assert.equal(due(12), 12);
  assert.equal(due(17.9), 12);
  assert.equal(due(18), 6);
  assert.equal(due(22), 2);
  assert.equal(due(23), 1);
  assert.equal(due(23.9), 1);
  assert.equal(due(24), null, 'too late to remind');
});

test('checked every five minutes, a report gets four reminders and no more', async () => {
  await chat();
  const sentAt = [];
  for (let minutes = 0; minutes <= 26 * 60; minutes += 5) {
    if (await remindAboutReports(at(minutes / 60))) sentAt.push(minutes / 60);
  }
  assert.deepEqual(sentAt, [12, 18, 22, 23]);
  assert.deepEqual(mail.map((m) => m.subject), ['12 hours', '6 hours', '2 hours', '1 hour'].map((t) => `Reminder: report due in ${t}`));
  assert.ok(mail.every((m) => m.to === 'reports@manchestergents.com'));
  assert.equal(alerts.length, 4);
  assert.ok(alerts.every((a) => a.urgent && a.path === '/admin/reports'));
  assert.doesNotMatch(JSON.stringify([mail, alerts]), /something private/);
});

test('dealt with: no more reminders', async () => {
  const row = await chat();
  assert.equal(await remindAboutReports(at(12)), 1);
  row.status = 'DISMISSED';
  assert.equal(await remindAboutReports(at(18)), 0);
  assert.equal(mail.length, 1);
});

test('after an outage only the latest reminder goes, saying what’s really left', async () => {
  await chat();
  assert.equal(await remindAboutReports(at(20.5)), 1);
  assert.equal(await remindAboutReports(at(20.6)), 0);
  assert.equal(mail[0].subject, 'Reminder: report due in 4 hours');
});

test('two checks at once send one reminder', async () => {
  await chat();
  const sent = await Promise.all([remindAboutReports(at(12)), remindAboutReports(at(12))]);
  assert.deepEqual(sent.sort(), [0, 1]);
  assert.equal(mail.length, 1);
});

test('several at once share one reminder; a message two members reported counts once', async () => {
  await chat();
  await chat({ reporterId: 'sam', createdAt: at(1) });
  content.push({ id: 'c1', kind: 'MEMBER', targetId: 'pat', status: 'OPEN', createdAt: at(0.5), remindedHours: null, reason: null, reporter: kit });
  assert.equal(await remindAboutReports(at(12.6)), 2);
  assert.equal(mail.length, 1);
  assert.equal(mail[0].subject, 'Reminder: 2 reports due, the first in 12 hours');
  assert.equal(await remindAboutReports(at(13.1)), 0, 'nor again when the second member’s report reaches 12 hours');
});

test('under 18 is marked urgent, without the member’s note', async () => {
  await chat({ reason: `${UNDER_18}: looks about 15`, message: { imageUrl: 'pinstripe:p1' } });
  await remindAboutReports(at(12));
  assert.match(mail[0].subject, /^Urgent: report due in 12 hours$/);
  assert.match(mail[0].text, /call 999/);
  assert.match(alerts[0].title, /^Urgent: /);
  assert.doesNotMatch(JSON.stringify([mail, alerts]), /looks about 15|pinstripe:/);
});

test('test members’ reports and test nights remind nobody', async () => {
  await chat({ reporter: { isTest: true } });
  content.push({ id: 'c1', kind: 'PHOTO', targetId: 'p', status: 'OPEN', createdAt: NOW, remindedHours: 0, reason: null, reporter: kit });
  assert.equal(await remindAboutReports(at(12)), 0);
  assert.equal(mail.length + alerts.length, 0);
});

test('a report is still followed up after the member who made it has left', async () => {
  await chat({ reporterId: null, reporter: null });
  content.push({ id: 'c1', kind: 'MEMBER', targetId: 'pat', status: 'OPEN', createdAt: NOW, remindedHours: null, reason: null, reporterId: null, reporter: null });
  assert.equal(await remindAboutReports(at(12)), 2);
  assert.equal(mail.length, 1);
});

test('a failed email doesn’t stop the notification', async (t) => {
  t.mock.method(console, 'error', () => {});
  setMailFails(true);
  await chat();
  assert.equal(await remindAboutReports(at(12)), 1);
  assert.equal(alerts.length, 1);
});

test('only the chat server can ask for the check, and not during maintenance', async () => {
  const ask = (secret) => POST(new Request('https://x/api/internal/report-reminders', { method: 'POST', headers: secret ? { authorization: `Bearer ${secret}` } : {} }));
  assert.equal((await ask(null)).status, 401);
  assert.equal((await ask('wrong')).status, 401);
  await chat({ createdAt: new Date(Date.now() - 12.5 * HOUR) });
  process.env.MAINTENANCE_MODE = '1';
  assert.equal((await ask('s')).status, 503);
  delete process.env.MAINTENANCE_MODE;
  const res = await ask('s');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, reminded: 1 });
  delete process.env.LINK_PREVIEW_SECRET;
  assert.equal((await ask('s')).status, 503);
});
