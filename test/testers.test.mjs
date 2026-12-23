// Beta testers on dev and UAT: choosing them lets them in and invites them,
// /selected-beta-tester shows each person the right thing, ticks and feedback
// are saved, and feedback is emailed to the club. None of it on the live site.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { call, cookie, db, load, mail, reset, setHost, setMailFails } from './helpers/site.mjs';

const UAT = 'uat.manchestergents.com';
const { default: Page } = await load('app/selected-beta-tester/page.js');
const { POST: choose } = await load('app/api/v1/admin/testers/route.js');
const { PATCH: added, DELETE: takeBack } = await load('app/api/v1/admin/testers/[id]/route.js');
const { PATCH: setStatus } = await load('app/api/v1/admin/tester-feedback/[id]/route.js');
const { GET: screenshot } = await load('app/api/v1/admin/tester-feedback/[id]/image/route.js');
const { POST: progress } = await load('app/api/v1/tester/progress/route.js');
const { POST: feedback } = await load('app/api/v1/tester/feedback/route.js');
const { POST: google } = await load('app/api/v1/tester/google-account/route.js');
const { claimInvitation } = await load('lib/testers.js');
const { TASKS, currentTicks, deviceGuess, taskTitle } = await load('lib/testerTasks.js');

const person = (id, extra = {}) => db.user.create({ data: { id, firstName: id[0].toUpperCase() + id.slice(1), instagramHandle: id, email: `${id}@example.com`, betaApprovedAt: null, ...extra } });
const signIn = (id, role = 'MEMBER') => {
  cookie.session = id && { user: { id, role, emailVerified: true } };
};
// As the browser does it, on UAT unless told otherwise.
const ask = (handler, body, { host = UAT, method = 'POST', id } = {}) => call(handler, { method, body, params: { id }, url: `https://${host}/api/x`, headers: { host } });
const form = (fields) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
const words = async () => renderToStaticMarkup(await Page()).replaceAll('&#x27;', '’').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

beforeEach(async () => {
  reset();
  setHost(UAT);
  delete process.env.TESTER_FEEDBACK_EMAIL;
  // The page asks for a tester's things with them.
  const find = db.user.rows;
  db.user.findUnique = async ({ where }) => {
    const user = find.find((u) => Object.entries(where).every(([k, v]) => u[k] === v));
    if (!user) return null;
    const theirs = (table) => table.rows.filter((row) => row.userId === user.id);
    return { ...user, betaTester: theirs(db.betaTester)[0] || null, betaTicks: theirs(db.betaTesterTick), betaFeedback: theirs(db.betaFeedback) };
  };
  db.betaTester.findUnique = async ({ where, include }) => {
    const row = db.betaTester.rows.find((r) => Object.entries(where).every(([k, v]) => r[k] === v));
    return row ? { ...row, ...(include ? { user: find.find((u) => u.id === row.userId) || null } : {}) } : null;
  };
  // A tick's key is its two columns.
  db.betaTesterTick.upsert = async ({ where: { userId_task: key }, create }) => {
    if (!db.betaTesterTick.rows.some((r) => r.userId === key.userId && r.task === key.task)) db.betaTesterTick.rows.push(create);
  };
  await person('leo', { role: 'ADMIN' });
  await person('sam');
});

test('the live site has none of it', async () => {
  setHost('www.manchestergents.com');
  signIn('leo', 'ADMIN');
  await assert.rejects(Page(), /not found/);
  const host = 'www.manchestergents.com';
  for (const [handler, body, method] of [[choose, { userIds: ['sam'] }, 'POST'], [progress, { task: 'rsvp', done: true }, 'POST'], [feedback, form({ body: 'x' }), 'POST'], [google, { email: 'a@example.com' }, 'POST'], [setStatus, { status: 'FIXED' }, 'PATCH'], [added, { googleAdded: true }, 'PATCH'], [takeBack, undefined, 'DELETE'], [screenshot, undefined, 'GET']]) {
    assert.equal((await ask(handler, body, { host, method, id: 'x' })).status, 404);
  }
  assert.equal(mail.length, 0);
  assert.equal(db.user.rows[1].betaApprovedAt, null);
});

test('only admins choose testers and see what they said', async () => {
  signIn('sam');
  for (const [handler, method] of [[choose, 'POST'], [added, 'PATCH'], [takeBack, 'DELETE'], [setStatus, 'PATCH'], [screenshot, 'GET']]) {
    assert.equal((await ask(handler, method === 'GET' ? undefined : {}, { method, id: 'x' })).status, 403);
  }
});

test('choosing a member lets them in at once, answers their request and invites them', async () => {
  await db.betaRequest.create({ data: { userId: 'sam' } });
  signIn('leo', 'ADMIN');
  const { status, json } = await ask(choose, { userIds: ['sam', 'sam'] });
  assert.equal(status, 200);
  assert.deepEqual(json.results.map(({ id, invited, problem }) => ({ id, invited, problem })), [{ id: 'sam', invited: true, problem: null }]);
  assert.ok(db.user.rows[1].betaApprovedAt);
  assert.equal(db.betaRequest.rows[0].status, 'APPROVED');
  assert.ok(db.betaTester.rows[0].invitedAt);
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, 'sam@example.com');
  assert.match(mail[0].subject, /selected to test/);
  assert.match(mail[0].text, /\/selected-beta-tester/);
});

test('without emailing: they’re in, and nothing is sent', async () => {
  signIn('leo', 'ADMIN');
  await ask(choose, { userIds: ['sam'], email: false });
  assert.ok(db.user.rows[1].betaApprovedAt);
  assert.equal(db.betaTester.rows[0].invitedAt, null);
  assert.equal(mail.length, 0);
});

test('the email fails: they’re still in, and the admin is told', async () => {
  signIn('leo', 'ADMIN');
  setMailFails(true);
  const { json } = await ask(choose, { userIds: ['sam'] });
  assert.equal(json.results[0].invited, false);
  assert.match(json.results[0].problem, /couldn’t be sent/);
  assert.ok(db.user.rows[1].betaApprovedAt);
  assert.equal(db.betaTester.rows[0].invitedAt, null);
});

test('someone who hasn’t joined: invited by address, and in as soon as they join with it', async () => {
  signIn('leo', 'ADMIN');
  await ask(choose, { address: 'New@Example.com' });
  assert.equal(mail[0].to, 'new@example.com');
  assert.match(mail[0].text, /Join the test site with this email address/);

  const other = await person('other');
  assert.equal(await claimInvitation(other), false);
  assert.equal(other.betaApprovedAt, null);
  const joined = await person('newbie', { email: 'new@example.com' });
  assert.equal(await claimInvitation(joined), true);
  assert.ok(joined.betaApprovedAt);
  assert.equal(db.betaTester.rows[0].userId, 'newbie');
  // Joined, so there's no invitation left to take back.
  assert.equal((await ask(takeBack, undefined, { method: 'DELETE', id: db.betaTester.rows[0].id })).status, 404);
});

test('a member’s own address chooses that member; an invitation can be taken back', async () => {
  signIn('leo', 'ADMIN');
  await ask(choose, { address: 'sam@example.com', email: false });
  assert.equal(db.betaTester.rows[0].userId, 'sam');
  await ask(choose, { address: 'later@example.com', email: false });
  assert.equal((await ask(takeBack, undefined, { method: 'DELETE', id: db.betaTester.rows[1].id })).status, 200);
  assert.equal(db.betaTester.rows.length, 1);
});

test('the page: signed out, not selected, first visit, coming back', async () => {
  signIn(null);
  assert.match(await words(), /You’ve been selected\. .*Sign in/);
  signIn('sam');
  const outside = await words();
  assert.match(outside, /This page is for selected testers\..*Ask to join the test/);
  assert.doesNotMatch(outside, /What to test/);
  assert.equal(db.betaTester.rows.length, 0);

  db.user.rows[1].betaApprovedAt = new Date();
  const first = await words();
  assert.match(first, /You’ve been selected\..*You’re already approved.*0 of 15 done.*What to test/);
  for (const task of TASKS) assert.ok(first.includes(task.title), task.title);
  assert.ok(db.betaTester.rows[0].lastSeenAt);

  await ask(progress, { task: 'sign-in-app', done: true });
  assert.match(await words(), /Welcome back, Sam\. You’ve done 1 of 15\. Next up: allow notifications\./);
});

test('ticks: saved once, undone, refused for anything not on the list or anyone not in the test', async () => {
  signIn('sam');
  assert.equal((await ask(progress, { task: 'rsvp', done: true })).status, 403);
  db.user.rows[1].betaApprovedAt = new Date();
  await ask(progress, { task: 'rsvp', done: true });
  await ask(progress, { task: 'rsvp', done: true });
  assert.deepEqual(db.betaTesterTick.rows, [{ userId: 'sam', task: 'rsvp' }]);
  await ask(progress, { task: 'rsvp', done: false });
  assert.equal(db.betaTesterTick.rows.length, 0);
  assert.equal((await ask(progress, { task: 'made-up', done: true })).status, 400);
  assert.deepEqual(currentTicks(['rsvp', 'rsvp', 'gone']), ['rsvp']);
});

test('feedback is saved and emailed to uat@, and a reply goes to the tester', async () => {
  signIn('sam');
  assert.equal((await ask(feedback, form({ body: 'Hello' }))).status, 403);
  db.user.rows[1].betaApprovedAt = new Date();
  const { status } = await ask(feedback, form({ body: 'It never buzzed.\n\n<b>Twice</b>', task: 'private-message', kind: 'STOPPED', device: 'Pixel 10, app' }));
  assert.equal(status, 200);
  const [row] = db.betaFeedback.rows;
  assert.equal(row.userId, 'sam');
  assert.equal(row.task, 'private-message');
  assert.equal(row.status, 'NEW');
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, 'uat@manchestergents.com');
  assert.equal(mail[0].replyTo, 'sam@example.com');
  assert.equal(mail[0].subject, 'Tester feedback: Message another tester privately (it stopped me)');
  assert.match(mail[0].text, /It never buzzed\.[^]*Pixel 10, app[^]*\/admin\/beta-testers\?tab=feedback/);
  assert.match(mail[0].html, /&lt;b&gt;Twice/);

  await ask(feedback, form({ body: 'Love it' }));
  assert.equal(mail[1].subject, 'Tester feedback: Anything else');
  assert.equal(db.betaFeedback.rows[1].task, null);

  signIn('leo', 'ADMIN');
  assert.equal((await ask(setStatus, { status: 'FIXED' }, { method: 'PATCH', id: row.id })).status, 200);
  assert.equal(row.status, 'FIXED');
  assert.equal((await ask(setStatus, { status: 'DONE' }, { method: 'PATCH', id: row.id })).status, 400);
});

test('feedback: kept when the email fails; empty, or with a file that isn’t a picture, is refused; test members’ isn’t emailed', async () => {
  signIn('sam');
  db.user.rows[1].betaApprovedAt = new Date();
  setMailFails(true);
  assert.equal((await ask(feedback, form({ body: 'Hello' }))).status, 200);
  assert.equal(db.betaFeedback.rows.length, 1);
  setMailFails(false);
  assert.match((await ask(feedback, form({ body: '  ' }))).json.error, /Tell us what happened/);
  assert.match((await ask(feedback, form({ body: 'x', screenshot: new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }) }))).json.error, /JPEG, PNG/);
  // The photo service isn't there (not set up in tests): said plainly, and nothing half saved.
  assert.match((await ask(feedback, form({ body: 'x', screenshot: new File(['x'], 'x.png', { type: 'image/png' }) }))).json.error, /take it off and send your words/);
  assert.equal(db.betaFeedback.rows.length, 1);
  db.user.rows[1].isTest = true;
  assert.equal((await ask(feedback, form({ body: 'From a test' }))).status, 200);
  assert.equal(mail.length, 0);
});

test('Android: the club is told once, then the tester is emailed the link', async () => {
  signIn('sam');
  db.user.rows[1].betaApprovedAt = new Date();
  await ask(google, { email: 'Sam@Gmail.example' });
  await ask(google, { email: 'sam@gmail.example' });
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, 'uat@manchestergents.com');
  assert.match(mail[0].text, /sam@gmail\.example/);

  signIn('leo', 'ADMIN');
  const { id } = db.betaTester.rows[0];
  assert.match((await ask(added, { googleAdded: true }, { method: 'PATCH', id })).json.error, /Edit app links/);
  await db.globalSetting.create({ data: { key: 'homeContent', value: JSON.stringify({ androidAppUrl: 'https://play.example/test' }) } });
  assert.equal((await ask(added, { googleAdded: true }, { method: 'PATCH', id })).status, 200);
  assert.ok(db.betaTester.rows[0].googleAddedAt);
  assert.equal(mail[1].to, 'sam@example.com');
  assert.match(mail[1].text, /https:\/\/play\.example\/test/);
  // Google's own words for its button and the app.
  assert.match(mail[1].text, /Open Google Play on your phone and install MCR Gents UAT\. https:\/\/play\.example\/test/);
  assert.doesNotMatch(mail[1].text, /unreviewed|Accept invite/);
  // They were on the page before it was added; now it has the link and says the same.
  signIn('sam');
  assert.match(await words(), /then Install \.[\s\S]*Google Play can’t find the app\?/);
});

test('the list: keys are unique, and a line taken off it still reads', () => {
  assert.equal(new Set(TASKS.map((t) => t.key)).size, TASKS.length);
  assert.equal(taskTitle('gone'), 'Something no longer on the list');
  assert.equal(deviceGuess('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)', 'app'), 'iPhone, app');
  assert.equal(deviceGuess('Mozilla/5.0 (Macintosh)', 'app'), '');
  assert.equal(deviceGuess('Mozilla/5.0 (Macintosh)', 'website'), 'Mac, website');
});
