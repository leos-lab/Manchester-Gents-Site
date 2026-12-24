// The club's numbers at their private address (lib/analytics/report.js,
// app/api/internal/analytics): who gets them, who is in them, and that nothing
// private goes with a member's name. Everything here is made up.
import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { db, load, reset } from './helpers/site.mjs';

const { GET } = await load('app/api/internal/analytics/route.js');
const { analyticsReport } = await load('lib/analytics/report.js');
const { MOST_VISITS_A_DAY } = await load('lib/analytics/settings.js');
const { getDisplayName } = await load('lib/displayName.js');
const { middleware } = await load('middleware.js');
const { NextRequest } = await import('next/server.js');

const SECRET = 'made-up-read-secret';
const WRITE_SECRET = 'made-up-write-secret';
const NOW = new Date('2027-03-31T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(NOW - days * DAY);
const day = (date) => new Date(`${date}T00:00:00Z`);

async function ask({ query = '?days=30', authorization = `Bearer ${SECRET}`, host = 'www.manchestergents.com' } = {}) {
  const res = await GET(new Request(`https://${host}/api/internal/analytics${query}`, { headers: { host, ...(authorization ? { authorization } : {}) } }));
  const text = await res.text();
  return { status: res.status, cache: res.headers.get('cache-control'), text, json: JSON.parse(text) };
}
// Straight in: `create` compares each row with all the others.
const addVisits = (rows) => {
  for (const row of rows) db.pageVisit.rows.push(row);
};
const report = async (query) => {
  const { status, json } = await ask({ query });
  assert.equal(status, 200);
  return json;
};

const SETTINGS = ['ANALYTICS_SKIP', 'ANALYTICS_OFF', 'COUNT_APPS', 'MAINTENANCE_MODE'];
beforeEach(() => {
  reset();
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: NOW });
  for (const name of SETTINGS) delete process.env[name];
  Object.assign(process.env, { ANALYTICS_READ_SECRET: SECRET, ANALYTICS_WRITE_SECRET: WRITE_SECRET });
});

// ---- rows ----

// Every private column has a value that's easy to find in a reply.
const PRIVATE = {
  passwordHash: 'private-hash',
  phoneNumber: 'private-phone',
  preferredContactMethod: 'private-contact',
  profilePhotoUrl: 'private-photo',
  profilePhotoOriginalUrl: 'private-original',
  avatarUrl: 'private-avatar',
  avatarPhotoId: 'private-avatar-id',
  bio: 'private-bio',
  fullName: 'Private Fullname',
  supporter: { stripeCustomerId: 'private-customer', status: 'private-support', amountPence: 987654 }
};
const member = (id, rest = {}) =>
  db.user.create({
    data: {
      ...PRIVATE,
      id,
      email: `${id}@private.example`,
      instagramHandle: `handle.${id}`,
      firstName: 'Alfie',
      lastName: 'Made-up',
      preferredName: null,
      name: null,
      shareFirstName: true,
      isTest: false,
      emailNews: false,
      emailVerifiedAt: ago(1),
      welcomeEmailSentAt: ago(1),
      eventsSignedUp: [],
      pushTokens: [],
      webPushSubscriptions: [],
      createdAt: ago(400),
      ...rest
    }
  });
const signIn = (userId, rest = {}) => db.signIn.create({ data: { userId, kind: 'WEB', signedInAt: ago(3), lastUsedAt: ago(1), ...rest } });
const visit = (date, visitor, rest = {}) =>
  db.pageVisit.create({ data: { day: day(date), visitor, page: '/', referrer: null, source: null, medium: null, campaign: null, content: null, country: 'GB', region: 'England', city: 'Manchester', device: 'phone', ...rest } });
const busy = (date, i) => ({ id: `id${i}`, day: day(date), visitor: `v${String(i).padStart(6, '0')}`, page: '/', referrer: null, source: null, medium: null, campaign: null, country: 'GB', region: null, city: null, device: 'phone' });
const join = (date, rest = {}) => db.webJoin.create({ data: { day: day(date), referrer: null, source: null, medium: null, campaign: null, ...rest } });
const night = (id, startTime, rest = {}) => db.event.create({ data: { id, slug: id, title: `The ${id}`, startTime, location: 'private-place', ...rest } });
// Relations are on the row itself in the test database.
const place = async (eventId, userId, rest = {}) => {
  const [event, user] = [db.event, db.user].map((table, i) => table.rows.find((row) => row.id === [eventId, userId][i]));
  const row = await db.eventSignup.create({ data: { eventId, userId, event, user, note: 'private-note', specialRequests: 'private-request', ...rest } });
  user.eventsSignedUp.push(row);
  return row;
};
// What it has run: the install is on the row, for the filters.
const ran = (installId, updateId, rest = {}) =>
  db.appInstallUpdate.create({ data: { installId, updateId, install: db.appInstall.rows.find((row) => row.id === installId), ...rest } });
const install = (id, rest = {}) =>
  db.appInstall.create({ data: { id, platform: 'ios', runtimeVersion: 'private-runtime', updateId: 'u1', builtIn: false, onLatest: true, firstSeenAt: ago(5), lastSeenAt: ago(1), ...rest } });

// A bit of everything, for the tests on the whole reply.
async function seed() {
  await member('one', { emailNews: true, pushTokens: [{ token: 'private-token' }], createdAt: ago(5) });
  await member('two', { firstName: 'Bert', shareFirstName: false, createdAt: ago(4) });
  await member('guest', { firstName: 'Guest', isPlaceholder: true });
  await signIn('one', { kind: 'IPHONE_APP', osVersion: 'iOS 27.2', appVersion: 'private-version' });
  await signIn('two');
  await night('spring', ago(10));
  await night('summer', ago(-10));
  await place('spring', 'one', { checkedInAt: ago(10), checkedInById: 'private-admin' });
  await place('spring', 'guest');
  await place('summer', 'two', { status: 'WAITLISTED' });
  await visit('2027-03-30', 'private-visitor', { source: 'instagram', medium: 'story', campaign: 'spring-social', content: 'private-content' });
  await visit('2027-03-30', 'private-visitor', { page: '/events/spring' });
  await visit('2027-03-31', 'private-other', { page: '/events/made-up-address', city: null });
  await join('2027-03-30', { source: 'instagram', medium: 'story', campaign: 'spring-social' });
  await db.activityDay.create({ data: { day: day('2027-03-30'), webOnly: 1, appOnly: 1, both: 0 } });
  await db.appUpdate.create({ data: { id: 'u1', platform: 'ios', runtimeVersion: 'private-runtime', publishedAt: ago(3), message: 'A fix' } });
  await install('private-install', { failedUpdateIds: ['private-failed'] });
  await ran('private-install', 'u1');
}

// ---- who gets in ----

test('401 without the secret, with a wrong one, and with the update server’s', async () => {
  await seed();
  for (const authorization of [null, 'Bearer ', 'Bearer wrong', `Bearer ${WRITE_SECRET}`, SECRET, `Basic ${SECRET}`, `Bearer ${SECRET}x`, `Bearer ${SECRET.toUpperCase()}`]) {
    const { status, json, cache } = await ask({ authorization });
    assert.deepEqual([status, json, cache], [401, { error: 'Not allowed.' }, 'no-store'], String(authorization));
  }
  // Nor from the address, where it would end up in logs.
  assert.equal((await ask({ authorization: null, query: `?days=30&secret=${SECRET}` })).status, 401);
});

test('503 while the secret isn’t set, whatever is sent', async () => {
  for (const unset of [undefined, '']) {
    if (unset === undefined) delete process.env.ANALYTICS_READ_SECRET;
    else process.env.ANALYTICS_READ_SECRET = unset;
    for (const authorization of [null, 'Bearer ', 'Bearer undefined', `Bearer ${WRITE_SECRET}`]) {
      const { status, cache, json } = await ask({ authorization });
      assert.deepEqual([status, cache, Object.keys(json)], [503, 'no-store', ['error']]);
    }
  }
});

test('nothing is read from the database without the secret', async (t) => {
  const reads = Object.values(db).filter((table) => table.rows).flatMap((table) => ['findMany', 'findFirst', 'groupBy'].map((name) => t.mock.method(table, name)));
  await ask({ authorization: 'Bearer wrong' });
  await ask({ query: '?days=5' });
  assert.equal(reads.reduce((sum, read) => sum + read.mock.callCount(), 0), 0);
});

test('only 7, 30, 90 or 365 days', async () => {
  for (const query of ['', '?days=', '?days=5', '?days=30.0', '?days=-7', '?days=1e2', '?days=__proto__', '?days= 7']) {
    const { status, cache } = await ask({ query });
    assert.deepEqual([status, cache], [400, 'no-store'], query);
  }
  for (const days of [7, 30, 90, 365]) assert.equal((await report(`?days=${days}`)).days, days);
});

test('503 during maintenance', async () => {
  process.env.MAINTENANCE_MODE = '1';
  assert.equal((await ask()).status, 503);
});

test('coming soon: the portal still gets through, and nobody without a bearer header', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ sessionVersion: '1', comingSoon: { enabled: true }, photoNotice: { enabled: true } }));
  const visitAs = (headers) => middleware(new NextRequest('https://numbers.example.com/api/internal/analytics?days=30', { headers: { host: 'numbers.example.com', ...headers } }));
  assert.equal((await visitAs({ authorization: `Bearer ${SECRET}` })).headers.get('x-middleware-next'), '1');
  assert.equal((await visitAs({})).status, 503);
});

// ---- when it can't answer ----

test('a missing table or no database is a clear 503, anything else a 500, with no details', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const cases = [
    [{ code: 'P2021' }, 503, 'The analytics tables aren’t on this database yet.'],
    [{ code: 'P2022' }, 503, 'The analytics tables aren’t on this database yet.'],
    [{ code: 'P1001' }, 503, 'Database unavailable.'],
    [{ code: 'P2010' }, 500, 'Something went wrong.'],
    [{}, 500, 'Something went wrong.']
  ];
  for (const [details, status, error] of cases) {
    const broken = t.mock.method(db.pageVisit, 'groupBy', async () => {
      throw Object.assign(new Error('private detail'), details);
    });
    const reply = await ask();
    assert.deepEqual([reply.status, reply.json, reply.cache], [status, { error }, 'no-store']);
    broken.mock.restore();
  }
  // Only the kind of error is logged.
  assert.deepEqual(log.mock.calls.map((call) => call.arguments), cases.map(([{ code }]) => ['Analytics: the report failed', code || 'Error']));
});

// ---- the whole reply ----

// Every name of a field in it, "list[].name" style.
function fields(value, path = '', found = new Set()) {
  if (Array.isArray(value)) for (const each of value) fields(each, `${path}[]`, found);
  else if (value && typeof value === 'object') for (const [key, each] of Object.entries(value)) fields(each, path ? `${path}.${key}` : key, found);
  else found.add(path);
  return found;
}

test('the reply has these fields and no others', async () => {
  await seed();
  await visit('2027-01-30', 'a');
  process.env.COUNT_APPS = '1';
  assert.deepEqual([...fields(await report())].sort(), [
    'apps', 'counting', 'days', 'from', 'madeAt', 'stage', 'to',
    'headline.activeMembers', 'headline.joined', 'headline.latestPercent', 'headline.visitors',
    'joining.confirmed', 'joining.firstNight', 'joining.inApp', 'joining.signedUp',
    'members.active', 'members.appOnly', 'members.both', 'members.webOnly',
    'members.list[].android', 'members.list[].app', 'members.list[].id', 'members.list[].iphone', 'members.list[].lastUsed', 'members.list[].name', 'members.list[].versions[]', 'members.list[].web',
    'members.trend[].appOnly', 'members.trend[].both', 'members.trend[].day', 'members.trend[].webOnly',
    'members.versions[].members', 'members.versions[].name', 'members.versions[].platform',
    'nights[].cameBack', 'nights[].date', 'nights[].firstTimers', 'nights[].id', 'nights[].noShows', 'nights[].places', 'nights[].slug', 'nights[].title', 'nights[].turnedUp', 'nights[].waiting',
    'reach.emailNews', 'reach.members', 'reach.push',
    'updates.cut', 'updates.latest.of', 'updates.latest.on', 'updates.latestPercent', 'updates.list[].android', 'updates.list[].failed',
    'updates.list[].ios.of', 'updates.list[].ios.on', 'updates.list[].ios.percent', 'updates.list[].message', 'updates.list[].publishedAt',
    'updates.needsStore.android', 'updates.needsStore.ios',
    'visits.before.visitors', 'visits.campaigns[].campaign', 'visits.campaigns[].joined', 'visits.campaigns[].medium', 'visits.campaigns[].source', 'visits.campaigns[].visitors',
    'visits.countries[].country', 'visits.countries[].visitors', 'visits.days[].day', 'visits.days[].pages', 'visits.days[].visitors',
    'visits.devices[].device', 'visits.devices[].visitors', 'visits.pages[].page', 'visits.pages[].title', 'visits.pages[].views',
    'visits.sources[].joined', 'visits.sources[].name', 'visits.sources[].visitors',
    'visits.towns[].country', 'visits.towns[].region', 'visits.towns[].town', 'visits.towns[].visitors', 'visits.visitors'
  ].sort());
});

test('no email, phone, handle, photo, support or other private value is anywhere in it', async () => {
  await seed();
  // Someone whose saved name is their handle, as an old account can have.
  await member('three', { firstName: null, lastName: null, name: 'handle.three' });
  await signIn('three');
  process.env.COUNT_APPS = '1';
  const { text, json } = await ask({ query: '?days=365' });
  assert.equal(json.members.list.length, 3);
  assert.doesNotMatch(text, /private|handle|987654|@/i);
  assert.ok(!text.includes(SECRET) && !text.includes(WRITE_SECRET));
  assert.equal(json.members.list.find(({ id }) => id === 'three').name, 'No name');
});

test('only the columns the sums need are asked for, and they all exist', async (t) => {
  await seed();
  const asked = {};
  for (const [name, table] of Object.entries(db)) {
    if (!table.rows) continue;
    for (const method of ['findMany', 'findFirst']) {
      const find = table[method];
      t.mock.method(table, method, async (query) => {
        (asked[name] ||= []).push(query);
        return find(query);
      });
    }
  }
  await report();

  const models = new Map(Prisma.dmmf.datamodel.models.map((model) => [model.name, new Map(model.fields.map((field) => [field.name, field.type]))]));
  const columns = (model, select, path = '') =>
    Object.entries(select).flatMap(([name, wanted]) => {
      if (name === '_count') return columns(model, wanted.select, `${path}_count.`);
      assert.ok(models.get(model).has(name), `${model}.${name}`);
      return wanted === true ? [`${path}${name}`] : columns(models.get(model).get(name), wanted.select, `${path}${name}.`);
    });
  const got = Object.fromEntries(
    Object.entries(asked).map(([name, queries]) => {
      const model = name[0].toUpperCase() + name.slice(1);
      // Without a `select`, every column would come.
      return [name, [...new Set(queries.flatMap((query) => columns(model, query.select)))].sort()];
    })
  );
  assert.deepEqual(got, {
    user: ['_count.pushTokens', '_count.webPushSubscriptions', 'createdAt', 'emailNews', 'emailVerifiedAt', 'eventsSignedUp.status', 'firstName', 'id', 'instagramHandle', 'lastName', 'name', 'preferredName', 'shareFirstName', 'welcomeEmailSentAt'],
    event: ['endTime', 'id', 'isTest', 'published', 'slug', 'startTime', 'title'],
    eventSignup: ['checkedInAt', 'eventId', 'status', 'user.id', 'user.isPlaceholder'],
    signIn: ['endedAt', 'kind', 'lastUsedAt', 'osVersion', 'signedInAt', 'userId'],
    activityDay: ['appOnly', 'both', 'day', 'webOnly'],
    pageVisit: ['campaign', 'city', 'country', 'day', 'device', 'medium', 'page', 'referrer', 'region', 'source', 'visitor'],
    webJoin: ['campaign', 'day', 'medium', 'referrer', 'source'],
    appInstall: ['builtIn', 'failedUpdateIds', 'id', 'lastSeenAt', 'onLatest', 'platform', 'runtimeVersion', 'updateId'],
    appInstallUpdate: ['installId', 'updateId'],
    appUpdate: ['id', 'message', 'platform', 'publishedAt', 'runtimeVersion']
  });
});

test('nothing is written', async (t) => {
  await seed();
  const WRITES = ['create', 'createMany', 'update', 'updateMany', 'upsert', 'delete', 'deleteMany'];
  const writes = Object.values(db).filter((table) => table.rows).flatMap((table) => WRITES.map((name) => t.mock.method(table, name)));
  await report();
  assert.equal(writes.reduce((sum, write) => sum + write.mock.callCount(), 0), 0);
});

test('with no rows at all, every number is nothing and every list empty', async () => {
  const { visits, ...rest } = await report('?days=7');
  assert.deepEqual(rest, {
    madeAt: '2027-03-31T12:00:00.000Z', from: '2027-03-25', to: '2027-03-31', days: 7, stage: 'prod', counting: true, apps: false,
    headline: { visitors: 0, joined: 0, activeMembers: 0, latestPercent: null },
    joining: { signedUp: 0, confirmed: 0, firstNight: 0, inApp: null },
    members: { active: 0, webOnly: 0, appOnly: 0, both: 0, list: [], versions: [], trend: [] },
    updates: { latestPercent: null, latest: { on: 0, of: 0 }, needsStore: { ios: 0, android: 0 }, list: [], cut: false },
    nights: [],
    reach: { push: 0, emailNews: 0, members: 0 }
  });
  assert.equal(visits.days.length, 7);
  assert.ok(Object.entries(visits).every(([name, value]) => name === 'days' || value === 0 || (name === 'before' ? value === null : value.length === 0)));
});

test('it says which copy of the site this is, and what is being counted', async () => {
  const says = async (host) => {
    const { stage, counting, apps } = (await ask({ host })).json;
    return [stage, counting, apps];
  };
  assert.deepEqual(await says('www.manchestergents.com'), ['prod', true, false]);
  process.env.COUNT_APPS = '1';
  assert.deepEqual(await says('uat.manchestergents.com'), ['uat', true, true]);
  process.env.ANALYTICS_OFF = '1';
  assert.deepEqual(await says('dev.manchestergents.com'), ['dev', false, false]);
});

// ---- who is in the numbers ----

test('test members, placeholders and ANALYTICS_SKIP are in no number or list', async () => {
  process.env.COUNT_APPS = '1';
  process.env.ANALYTICS_SKIP = 'Reviewer@Private.example';
  await seed();
  const before = await report();
  const unseen = { createdAt: ago(2), emailNews: true, pushTokens: [{}] };
  await member('tester', { ...unseen, firstName: 'Tester', isTest: true });
  await member('reviewer', { ...unseen, firstName: 'Reviewer' });
  await member('held', { ...unseen, firstName: 'Held', isPlaceholder: true });
  for (const id of ['tester', 'reviewer', 'held']) {
    await signIn(id);
    await signIn(id, { kind: 'ANDROID_APP', osVersion: 'Android 17' });
  }
  for (const id of ['tester', 'reviewer']) await place('spring', id, { checkedInAt: ago(10) });
  assert.deepEqual(await report(), before);
});

test('a night counts its guests without an account, but they are not first-timers', async () => {
  await seed();
  const [summer, spring] = (await report()).nights;
  assert.deepEqual([spring.slug, summer.slug], ['spring', 'summer']);
  assert.deepEqual([spring.places, spring.turnedUp, spring.noShows, spring.firstTimers], [2, 1, 1, 1]);
  assert.deepEqual([summer.waiting, summer.turnedUp, summer.firstTimers], [1, null, null]);
});

test('members are named as the site names them, and never by a hidden name', async () => {
  const people = {
    full: { firstName: 'Alfie', lastName: 'Made-up', shareFirstName: true },
    hidden: { firstName: 'Bertram', lastName: 'Secretname', preferredName: 'Bertie', name: 'Bertram Secretname', shareFirstName: false },
    first: { firstName: 'Cecil', lastName: 'Secretname', name: 'Cecil Secretname', shareFirstName: false },
    preferred: { firstName: 'David', lastName: 'Made-up', preferredName: 'Dai', shareFirstName: true }
  };
  for (const [id, names] of Object.entries(people)) {
    await member(id, names);
    await signIn(id);
  }
  const { text, json } = await ask();
  const shown = Object.fromEntries(json.members.list.map(({ id, name }) => [id, name]));
  assert.deepEqual(shown, { full: 'Alfie Made-up', hidden: 'Bertie', first: 'Cecil', preferred: 'Dai' });
  for (const user of db.user.rows) assert.equal(shown[user.id], getDisplayName(user));
  assert.doesNotMatch(text, /Secretname|Bertram/);
});

// ---- the period ----

test('the period is UK days up to today, and the first one starts at midnight here', async () => {
  // 00:30 on 1 July in the UK, still 30 June in UTC.
  mock.timers.setTime(Date.parse('2027-06-30T23:30:00Z'));
  await member('in', { createdAt: new Date('2027-06-24T23:00:00Z') }); // midnight on the 25th
  await member('out', { createdAt: new Date('2027-06-24T22:59:59Z') });
  for (const date of ['2027-06-24', '2027-06-25', '2027-07-01']) await visit(date, 'a');
  const { from, to, visits, headline, joining } = await report('?days=7');
  assert.deepEqual([from, to, visits.days.length], ['2027-06-25', '2027-07-01', 7]);
  assert.deepEqual([headline.visitors, headline.joined, joining.signedUp], [2, 1, 1]);
});

test('365 days, whatever the clocks do in between', async () => {
  const { from, to, visits } = await report('?days=365');
  assert.deepEqual([from, to, visits.days.length], ['2026-04-01', '2027-03-31', 365]);
});

test('only nights in the period and those to come, but first-timers know the whole history', async () => {
  await member('regular');
  await member('fresh');
  await night('long-ago', ago(200));
  await night('recent', ago(10));
  await night('next', ago(-5));
  await night('after-next', ago(-15));
  await night('draft', ago(3), { published: false });
  await night('trial', ago(3), { isTest: true });
  for (const id of ['long-ago', 'recent', 'draft', 'trial']) await place(id, 'regular');
  await place('recent', 'fresh');
  const { nights } = await report();
  assert.deepEqual(nights.map(({ id, firstTimers }) => [id, firstTimers]), [['next', null], ['recent', 1]]);
  assert.deepEqual((await report('?days=365')).nights.map(({ id }) => id), ['next', 'recent', 'long-ago']);
});

test('pages name published nights only; the rest are "other"', async () => {
  await night('spring', ago(10));
  await night('draft', ago(-3), { published: false });
  await night('trial', ago(-3), { isTest: true });
  for (const slug of ['spring', 'draft', 'trial', 'never-was']) await visit('2027-03-30', 'a', { page: `/events/${slug}` });
  assert.deepEqual((await report()).visits.pages, [
    { page: '/events/spring', title: 'The spring', views: 1 },
    { page: 'other', title: null, views: 3 }
  ]);
});

test('a first night is a place at a real one', async () => {
  await night('spring', ago(10));
  await night('draft', ago(3), { published: false });
  await night('trial', ago(3), { isTest: true });
  for (const id of ['spring', 'draft', 'trial']) {
    await member(`at-${id}`, { createdAt: ago(12) });
    await place(id, `at-${id}`);
  }
  await member('unconfirmed', { createdAt: ago(12), emailVerifiedAt: null, welcomeEmailSentAt: null });
  const { signedUp, confirmed, firstNight } = (await report()).joining;
  assert.deepEqual([signedUp, confirmed, firstNight], [4, 3, 1]);
});

test('joined in the app: sign-ups the website didn’t count, never below nothing', async () => {
  const inApp = async (query) => (await report(query)).joining.inApp;
  await member('early', { createdAt: ago(20) });
  // Nothing was ever counted, so nobody can say.
  assert.equal(await inApp(), null);
  // Counting began here: "early" may well have joined on the website.
  await visit('2027-03-27', 'a');
  assert.equal(await inApp(), 0);
  await member('late', { createdAt: ago(2) });
  await member('later', { createdAt: ago(1) });
  await join('2027-03-29');
  assert.equal(await inApp(), 1);
  // A "joined" holds no member, so a test member's can't be told apart.
  await member('tester', { createdAt: ago(1), isTest: true });
  await join('2027-03-30');
  await join('2027-03-30');
  assert.equal(await inApp(), 0);
});

test('joined in the app: counting began with the first visit ever, not the first in the period', async () => {
  const inApp = async () => (await report('?days=7')).joining.inApp;
  await member('quiet', { createdAt: ago(6) }); // the 25th, with no visits
  // A day is saved with counting off too, so it says nothing about when that began.
  await db.activityDay.create({ data: { day: day('2027-01-01'), webOnly: 0, appOnly: 0, both: 0 } });
  assert.equal(await inApp(), null);
  await visit('2027-03-30', 'a');
  assert.equal(await inApp(), 0);
  await visit('2027-02-01', 'a');
  assert.equal(await inApp(), 1);
});

// ---- the days before ----

test('visitors in as many days just before, counted as the headline counts them', async () => {
  const before = async (query) => (await report(query)).visits.before;
  await visit('2027-03-18', 'a'); // the first day of the seven before the 25th
  assert.deepEqual(await before('?days=7'), { visitors: 1 });
  await visit('2027-03-18', 'a', { page: '/privacy' });
  await visit('2027-03-24', 'a');
  await visit('2027-03-24', 'b');
  await visit('2027-03-25', 'c'); // in the period
  await visit('2027-03-17', 'd'); // too early
  assert.deepEqual(await before('?days=7'), { visitors: 3 });
  // The same days as a period of their own give the same number.
  mock.timers.setTime(Date.parse('2027-03-24T12:00:00Z'));
  assert.equal((await report('?days=7')).headline.visitors, 3);
});

test('no number for the days before when counting began during them', async (t) => {
  const counted = t.mock.method(db, '$queryRaw');
  assert.equal((await report('?days=7')).visits.before, null);
  await visit('2027-03-19', 'a');
  assert.equal((await report('?days=7')).visits.before, null);
  assert.equal(counted.mock.callCount(), 0);
});

test('nor when they are older than visits are kept, as they always are for 365 days', async () => {
  // Left behind by a clean-up that failed.
  for (const date of ['2024-01-01', '2026-02-28', '2027-01-01']) await visit(date, 'a');
  assert.equal((await report('?days=365')).visits.before, null);
  assert.deepEqual((await report('?days=90')).visits.before, { visitors: 0 });
});

test('nor when a day was too big, so that one number is cut and the other isn’t', async () => {
  await visit('2027-01-01', 'a');
  addVisits(Array.from({ length: 20_001 }, (_, i) => busy('2027-03-20', i)));
  assert.equal((await report('?days=7')).visits.before, null); // that day is in the days before
  const { before, cutDays } = (await report('?days=30')).visits;
  assert.deepEqual([before, cutDays], [null, ['2027-03-20']]); // and here in the period
});

test('if they can’t be counted there’s no number, and the rest still comes', async (t) => {
  await seed();
  await visit('2027-01-01', 'a');
  const log = t.mock.method(console, 'error', () => {});
  t.mock.method(db, '$queryRaw', async () => {
    throw Object.assign(new Error('private detail'), { code: 'P2010', meta: { code: '42P01', message: 'private detail' } });
  });
  const { visits } = await report();
  assert.deepEqual([visits.before, visits.visitors], [null, 2]);
  assert.deepEqual(log.mock.calls.map((call) => call.arguments), [['Analytics: counting the visitors before failed', 'P2010', '42P01']]);
});

// ---- a lot of visits ----

test('visits are read as whole days, one batch of at most 20,000 at a time', async (t) => {
  for (const [date, rows] of [['2027-03-25', 12_000], ['2027-03-26', 8_000], ['2027-03-28', 1], ['2027-03-30', 19_999], ['2027-03-31', 3]]) {
    addVisits(Array.from({ length: rows }, (_, i) => busy(date, i)));
  }
  const find = db.pageVisit.findMany;
  const sizes = [];
  let reading = 0;
  t.mock.method(db.pageVisit, 'findMany', async (query) => {
    reading += 1;
    assert.equal(reading, 1, 'one at a time');
    const rows = await find(query);
    await new Promise(setImmediate);
    sizes.push(rows.length);
    reading -= 1;
    return rows;
  });
  const { visits } = await report('?days=7');
  assert.deepEqual(sizes, [20_000, 20_000, 3]);
  assert.deepEqual(visits.days.map((each) => each.pages), [12_000, 8_000, 0, 1, 0, 19_999, 3]);
  assert.deepEqual(visits.cutDays, []);
});

test('a day over 20,000 is cut to its first ones, the same each time, and named', async () => {
  // Backwards, so the order isn't simply the one they were saved in.
  addVisits(Array.from({ length: 20_002 }, (_, i) => ({ ...busy('2027-03-30', 20_001 - i), source: i < 2 ? 'last' : null })));
  addVisits([busy('2027-03-29', 1), busy('2027-03-31', 1)]);
  const { visits } = await report('?days=7');
  assert.deepEqual(visits.cutDays, ['2027-03-30']);
  assert.deepEqual(visits.days.slice(-3), [
    { day: '2027-03-29', visitors: 1, pages: 1 },
    { day: '2027-03-30', visitors: 20_000, pages: 20_000 },
    { day: '2027-03-31', visitors: 1, pages: 1 }
  ]);
  assert.deepEqual(visits.sources.map((line) => line.name), ['Direct or unknown']);
});

test('a day that reached the daily limit is named too: visits after that weren’t kept', async () => {
  const fill = (date, count) => addVisits(Array.from({ length: count }, (_, i) => busy(date, i)));
  fill('2027-03-30', MOST_VISITS_A_DAY);
  fill('2027-03-29', MOST_VISITS_A_DAY - 1);
  fill('2027-03-01', 1);
  const { visits } = await report('?days=7');
  assert.deepEqual([visits.cutDays, visits.before], [['2027-03-30'], null]);
  mock.timers.setTime(Date.parse('2027-04-06T12:00:00Z')); // now it's in the days before
  const later = (await report('?days=7')).visits;
  assert.deepEqual([later.cutDays, later.before], [[], null]);
});

test('one full day leaves a year’s report plenty of room', () => {
  assert.ok(MOST_VISITS_A_DAY <= 300_000 / 10);
});

test('rows written while it reads can’t grow a batch without limit', async (t) => {
  addVisits([busy('2027-03-30', 0)]);
  const { groupBy } = db.pageVisit;
  t.mock.method(db.pageVisit, 'groupBy', async (query) => {
    const counts = await groupBy(query);
    addVisits(Array.from({ length: 5000 }, (_, i) => busy('2027-03-30', i + 1)));
    return counts;
  });
  assert.equal((await report()).visits.visitors, 1001);
});

test('over 300,000 visits: a 503 that says so, before reading any', async (t) => {
  t.mock.method(console, 'error', () => {});
  const find = t.mock.method(db.pageVisit, 'findMany', async () => []);
  let last = 1;
  t.mock.method(db.pageVisit, 'groupBy', async () => [{ day: day('2027-03-30'), _count: { _all: 299_999 } }, { day: day('2027-03-31'), _count: { _all: last } }]);
  assert.equal((await ask()).status, 200);
  assert.equal(find.mock.callCount(), 2);
  last = 2;
  const { status, json, cache } = await ask();
  assert.deepEqual([status, json, cache], [503, { error: 'Too many visits to add up. Ask for fewer days.', code: 'TOO_MANY_VISITS' }, 'no-store']);
  assert.equal(find.mock.callCount(), 2);
});

test('the trend is what was saved in the period, and today', async () => {
  await member('one');
  await signIn('one');
  const saved = (date, webOnly) => db.activityDay.create({ data: { day: day(date), webOnly, appOnly: 0, both: 0 } });
  await saved('2027-03-24', 4);
  await saved('2027-03-25', 3);
  await saved('2027-03-28', 0); // no data
  await saved('2027-03-31', 0); // made when the day began
  assert.deepEqual((await report('?days=7')).members.trend.map((row) => [row.day, row.webOnly]), [['2027-03-25', 3], ['2027-03-31', 1]]);
});

test('updates look at the installs seen in the last 30 days, with all they’ve run and when each runtime was first seen', async () => {
  const update = (id, publishedAt) => db.appUpdate.create({ data: { id, platform: 'ios', runtimeVersion: 'r1', publishedAt, message: id } });
  await update('u1', ago(300));
  await update('u2', ago(100));
  await install('a', { runtimeVersion: 'r1', updateId: 'u1', firstSeenAt: ago(310) });
  await install('b', { runtimeVersion: 'r1', updateId: null, builtIn: true, onLatest: false, firstSeenAt: ago(310) });
  await install('c', { runtimeVersion: 'r0', updateId: null, builtIn: true, firstSeenAt: ago(320) });
  await ran('b', 'u2');
  await install('gone', { runtimeVersion: 'r0', updateId: null, firstSeenAt: ago(330), lastSeenAt: ago(200) });
  const { updates, headline } = await report('?days=7');
  assert.deepEqual(updates.latest, { on: 1, of: 2 });
  assert.equal(headline.latestPercent, 50);
  assert.equal(updates.needsStore.ios, 1);
  assert.deepEqual(updates.list.map((line) => line.message), ['u2', 'u1']);
});

test('the headline is the same numbers as below it', async () => {
  await seed();
  const { headline, visits, joining, members, updates } = await analyticsReport({ days: 30, stage: 'dev', now: NOW });
  assert.deepEqual(headline, { visitors: 2, joined: 2, activeMembers: 2, latestPercent: 100 });
  assert.deepEqual([visits.visitors, joining.signedUp, members.active, updates.latestPercent], [2, 2, 2, 100]);
});

// ---- a lot of installs ----

const MANY = 5000;
const phone = (i, rest = {}) => ({ id: `p${i}`, platform: 'ios', runtimeVersion: 'r1', updateId: null, builtIn: false, onLatest: false, failedUpdateIds: [], firstSeenAt: ago(5), lastSeenAt: new Date(ago(1) - i), ...rest });

test('only installs seen in the last 30 days are read, and what they ran', async (t) => {
  await db.appUpdate.create({ data: { id: 'u1', platform: 'ios', runtimeVersion: 'r1', publishedAt: ago(100), message: 'A fix' } });
  await install('here', { runtimeVersion: 'r1' });
  await install('gone', { runtimeVersion: 'r1', lastSeenAt: ago(31) });
  for (const id of ['here', 'gone']) for (const updateId of ['u1', 'made-up']) await ran(id, updateId);
  const read = {};
  for (const name of ['appInstall', 'appInstallUpdate']) {
    const find = db[name].findMany;
    t.mock.method(db[name], 'findMany', async (query) => (read[name] = await find(query)));
  }
  const { updates } = await report();
  assert.deepEqual([read.appInstall.map(({ id }) => id), read.appInstallUpdate], [['here'], [{ installId: 'here', updateId: 'u1' }]]);
  assert.equal(updates.cut, false);
});

test('over 5,000 installs, the last seen are the ones counted, and it says so', async () => {
  await db.appUpdate.create({ data: { id: 'u1', platform: 'ios', runtimeVersion: 'r1', publishedAt: ago(10), message: 'A fix' } });
  const rows = Array.from({ length: MANY }, (_, i) => phone(i));
  db.appInstall.rows.push(...rows.reverse());
  assert.deepEqual([(await report()).updates.latest, (await report()).updates.cut], [{ on: 0, of: MANY }, false]);
  await install('latest', { runtimeVersion: 'r1', lastSeenAt: NOW });
  const { latest, cut } = (await report()).updates;
  assert.deepEqual([latest, cut], [{ on: 1, of: MANY }, true]);
});

test('over 50,000 updates run, the latest are the ones counted, and it says so', async () => {
  await db.appUpdate.create({ data: { id: 'u1', platform: 'ios', runtimeVersion: 'r1', publishedAt: ago(10), message: 'A fix' } });
  await install('early', { runtimeVersion: 'r1', updateId: null });
  await install('late', { runtimeVersion: 'r1', updateId: null });
  await ran('early', 'u1', { firstSeenAt: ago(9) });
  const late = { installId: 'late', updateId: 'u1', install: db.appInstall.rows[1], firstSeenAt: ago(1) };
  for (let i = 1; i < 50_000; i += 1) db.appInstallUpdate.rows.push(late);
  const both = (await report()).updates;
  assert.deepEqual([both.latest, both.cut], [{ on: 2, of: 2 }, false]);
  db.appInstallUpdate.rows.push(late);
  const one = (await report()).updates;
  assert.deepEqual([one.latest, one.cut], [{ on: 1, of: 2 }, true]);
});
