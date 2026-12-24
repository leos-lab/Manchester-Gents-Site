// Counting website visits (app/api/visit) and noting where a new website member
// came from (lib/analytics/visits.js). Times are pinned so a test can have a
// day of its own.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { cookie, db, load, reset, setCf, workerEnv } from './helpers/site.mjs';

// Loaded first: on Node it mustn't think it's on Workers…
const { settled } = await load('lib/analytics/afterReply.js');
// …but rate limits only count there.
Object.defineProperty(globalThis.navigator, 'userAgent', { value: 'Cloudflare-Workers' });
const { POST } = await load('app/api/visit/route.js');
const { saveWebJoin } = await load('lib/analytics/visits.js');
const { visitorCode } = await load('lib/analytics/visitorCode.js');
const { ukDay, dayDate } = await load('lib/analytics/clean.js');
const { MOST_VISITS_A_DAY } = await load('lib/analytics/settings.js');
const { POST: register } = await load('app/api/register/route.js');

const IP = '203.0.113.7';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148';
const HOST = 'www.manchestergents.com';
const request = ({ path = '/api/visit', body, headers = {} } = {}) =>
  new Request(`https://${HOST}${path}`, {
    method: 'POST',
    headers: { host: HOST, 'user-agent': UA, 'cf-connecting-ip': IP, ...headers },
    body,
    duplex: 'half'
  });

// Sends a visit, and waits for what's done after the reply.
async function send(body = { page: '/events' }, headers) {
  const res = await POST(request({ body: typeof body === 'string' || body instanceof ReadableStream ? body : JSON.stringify(body), headers }));
  assert.equal(res.status, 204);
  assert.equal(await res.text(), '');
  await settled();
}
const rows = () => db.pageVisit.rows;

beforeEach((t) => {
  reset();
  delete process.env.ANALYTICS_OFF;
  delete process.env.MAINTENANCE_MODE;
  t.mock.method(console, 'error', () => {});
});

test('a visit is saved with these things and nothing else', async (t) => {
  const create = t.mock.method(db.pageVisit, 'create');
  setCf({ country: 'GB', region: ' England ', city: 'Manchester', latitude: '53.48', longitude: '-2.24', postalCode: 'M1' });
  await send({
    page: '/members/someone?token=abc',
    referrer: 'https://l.instagram.com/?u=secret',
    utm: { source: 'Instagram', medium: 'bio', campaign: 'Launch', content: 'link 1' }
  });
  assert.equal(create.mock.callCount(), 1);
  const { data } = create.mock.calls[0].arguments[0];
  const { visitor, ...rest } = data;
  assert.deepEqual(rest, {
    day: dayDate(ukDay()),
    page: '/members/[handle]',
    referrer: 'instagram.com',
    source: 'instagram',
    medium: 'bio',
    campaign: 'launch',
    content: 'link 1',
    country: 'GB',
    region: 'England',
    city: 'Manchester',
    device: 'phone'
  });
  assert.equal(visitor, await visitorCode({ ip: IP, userAgent: UA, day: ukDay() }));
});

test('no IP address, User-Agent, place more exact than the town, or anything after "?" in the row', async () => {
  setCf({ latitude: '53.4808', longitude: '-2.2426', postalCode: 'M1 1AA' });
  await send({ page: '/reset-password?token=hidden', referrer: 'https://example.com/path?q=private' });
  const saved = JSON.stringify(rows()[0]);
  for (const secret of [IP, 'Mozilla', 'iPhone OS', 'hidden', 'private', '53.4808', '-2.2426', 'M1 1AA']) assert.ok(!saved.includes(secret), secret);
});

test('a signed-in member’s row holds nothing of theirs', async () => {
  cookie.token = { id: 'member-1', sub: 'member-1', role: 'MEMBER', email: 'someone@example.com', displayName: 'Some One', signInId: 'sign-in-1' };
  await send();
  const saved = JSON.stringify(rows()[0]);
  for (const theirs of ['member-1', 'someone@example.com', 'Some One', 'sign-in-1']) assert.ok(!saved.includes(theirs), theirs);
});

test('our own site is not a referrer', async () => {
  await send({ page: '/events', referrer: `https://${HOST}/` });
  assert.equal(rows()[0].referrer, null);
});

test('hostile fields are saved as nothing', async () => {
  const long = 'a'.repeat(500);
  for (const bad of [null, 7, true, ['https://example.com/'], { toString: 'x' }, { source: { deep: ['x'] } }]) {
    await send({ page: '/events', referrer: bad, utm: bad });
    await send({ page: '/events', utm: { source: bad, medium: bad, campaign: bad, content: bad } });
  }
  assert.equal(rows().length, 12);
  for (const row of rows()) assert.deepEqual([row.referrer, row.source, row.medium, row.campaign, row.content], [null, null, null, null, null]);
  await send({ page: '/events', utm: { source: long } });
  assert.equal(rows().at(-1).source.length, 60);
});

test('a body that names no page saves nothing', async () => {
  for (const body of ['null', '[]', '"/events"', '7', '{}', '{"page":["/events"]}', '{"page":{"a":1}}', '{"page":null}', '{"page":"events"}']) await send(body);
  assert.equal(rows().length, 0);
});

test('country: Cloudflare’s, else its header, else nothing; region and town cut to 60', async () => {
  await send(undefined, { 'cf-ipcountry': 'IE' });
  setCf({ country: 'FR', region: 'r'.repeat(100), city: 42 });
  await send(undefined, { 'cf-ipcountry': 'IE' });
  setCf(undefined);
  await send();
  assert.deepEqual(rows().map((row) => row.country), ['IE', 'FR', null]);
  assert.deepEqual([rows()[1].region.length, rows()[1].city], [60, null]);
});

test('a long tag or place is cut between characters, without what the database would refuse', async () => {
  setCf({ country: 'GB', region: `a${'😀'.repeat(80)}`, city: 'Man\0chester\ud800' });
  await send({ page: '/events', utm: { source: `a${'𝐚'.repeat(80)}`, campaign: 'é'.repeat(80) } });
  const [row] = rows();
  assert.equal(row.source, `a${'𝐚'.repeat(59)}`);
  assert.equal(row.campaign, 'é'.repeat(60));
  assert.equal(row.region, `a${'😀'.repeat(59)}`);
  assert.equal(row.city, 'Manchester\ufffd');
  setCf({ city: '\0' });
  await send();
  assert.equal(rows()[1].city, null);
});

test('Sec-GPC: nothing saved', async () => {
  await send(undefined, { 'sec-gpc': '1' });
  assert.equal(rows().length, 0);
});

test('a bot: nothing saved', async () => {
  await send(undefined, { 'user-agent': 'Googlebot/2.1' });
  await send(undefined, { 'user-agent': '' });
  assert.equal(rows().length, 0);
});

test('a signed-in admin: nothing saved', async () => {
  cookie.token = { role: 'ADMIN' };
  await send();
  assert.equal(rows().length, 0);
});

test('an admin page: nothing saved', async () => {
  await send({ page: '/admin' });
  await send({ page: '/events/some-night/admin' });
  assert.equal(rows().length, 0);
});

const sized = (bytes, filler = 'a') => {
  const empty = JSON.stringify({ page: '/events', x: '' });
  const count = Math.floor((bytes - Buffer.byteLength(empty)) / Buffer.byteLength(filler));
  return JSON.stringify({ page: '/events', x: filler.repeat(count) });
};

test('a body of 2 KB is read', async () => {
  const body = sized(2048);
  assert.equal(Buffer.byteLength(body), 2048);
  await send(body);
  assert.equal(rows().length, 1);
});

test('a body over 2 KB: nothing saved, whatever Content-Length says', async () => {
  await send(sized(2049));
  await send(sized(5000), { 'content-length': '10' });
  assert.equal(rows().length, 0);
});

test('the limit counts bytes, not characters', async () => {
  const body = sized(3000, 'é');
  assert.ok(body.length < 2048);
  await send(body);
  assert.equal(rows().length, 0);
});

test('a body sent in pieces stops being read once it’s too long', async () => {
  let pulled = 0;
  let cancelled = false;
  const endless = new ReadableStream({
    pull(controller) {
      pulled += 1;
      controller.enqueue(new Uint8Array(1024).fill(32));
    },
    cancel() {
      cancelled = true;
    }
  });
  await send(endless);
  assert.ok(cancelled && pulled < 10, `${pulled} pieces`);
  assert.equal(rows().length, 0);
});

test('not JSON, or no body: nothing saved', async () => {
  await send('page=/events');
  await send('');
  assert.equal((await POST(request())).status, 204);
  await settled();
  assert.equal(rows().length, 0);
});

test('rate limited: nothing saved', async () => {
  const keys = [];
  workerEnv.RL_VISIT = { limit: async ({ key }) => ({ success: keys.push(key) < 2 }) };
  await send();
  await send();
  assert.equal(rows().length, 1);
  assert.deepEqual(keys, [`RL_VISIT:${IP}:`, `RL_VISIT:${IP}:`]);
});

test('rate limited for everyone together: nothing saved, and one busy sender doesn’t use that up', async () => {
  const keys = [];
  workerEnv.RL_VISIT = { limit: async ({ key }) => ({ success: !key.includes('203.0.113.99') }) };
  workerEnv.RL_VISIT_ALL = { limit: async ({ key }) => ({ success: keys.push(key) < 2 }) };
  await send(undefined, { 'cf-connecting-ip': '203.0.113.99' });
  assert.deepEqual(keys, []);
  await send();
  await send(undefined, { 'cf-connecting-ip': '203.0.113.8' });
  assert.equal(rows().length, 1);
  assert.deepEqual(keys, ['RL_VISIT_ALL:only:', 'RL_VISIT_ALL:only:']);
});

test('an IPv6 sender’s whole network shares its limit', async () => {
  const keys = [];
  workerEnv.RL_VISIT = { limit: async ({ key }) => ({ success: keys.push(key) > 0 }) };
  for (const ip of ['2001:db8:1:2::1', '2001:db8:1:2:aaaa::9']) await send(undefined, { 'cf-connecting-ip': ip });
  assert.deepEqual(keys, Array(2).fill('RL_VISIT:2001:db8:1:2::/64:'));
});

test('a day keeps so many visits and no more; the next day starts again', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-04-10T12:00:00Z') });
  const warned = t.mock.method(console, 'warn', () => {});
  // Straight in: `create` compares each row with all the others.
  const add = (day, count) => {
    for (let n = 0; n < count; n += 1) rows().push({ id: `${day}-${n}`, day: dayDate(day) });
  };
  add('2027-04-09', MOST_VISITS_A_DAY);
  add('2027-04-10', MOST_VISITS_A_DAY - 1);
  const today = () => rows().filter((row) => row.day.getTime() === dayDate(ukDay()).getTime()).length;
  await send();
  assert.equal(today(), MOST_VISITS_A_DAY);
  const count = t.mock.method(db.pageVisit, 'count');
  await send();
  await send();
  assert.equal(today(), MOST_VISITS_A_DAY);
  assert.equal(count.mock.callCount(), 1); // once it's known to be full, it isn't asked again
  assert.deepEqual(warned.mock.calls.map((call) => call.arguments), [['Analytics: no more visits are kept today']]);
  t.mock.timers.setTime(Date.parse('2027-04-11T12:00:00Z'));
  await send();
  assert.equal(today(), 1);
});

test('the save failing changes nothing for the caller, and logs nothing about the visit', async (t) => {
  t.mock.method(db.pageVisit, 'create', async () => {
    throw new Error(`could not save ${IP}`);
  });
  await send();
  assert.equal(console.error.mock.callCount(), 1);
  assert.ok(!JSON.stringify(console.error.mock.calls[0].arguments).includes(IP));
});

test('a failure before the save is still 204', async (t) => {
  const broken = request({ body: '{"page":"/events"}' });
  t.mock.method(broken.headers, 'get', () => {
    throw new Error('broken');
  });
  assert.equal((await POST(broken)).status, 204);
});

test('counting off: nothing saved', async () => {
  process.env.ANALYTICS_OFF = '1';
  await send();
  assert.equal(rows().length, 0);
});

test('from our own pages, or with no Origin: counted', async () => {
  await send(undefined, { origin: `https://${HOST}` });
  await send();
  assert.equal(rows().length, 2);
});

test('from another site: nothing saved', async () => {
  for (const origin of ['https://evil.example', `https://${HOST}.evil.example`, 'null', '']) await send(undefined, { origin });
  assert.equal(rows().length, 0);
});

test('another site can’t use up a visitor’s rate limit', async (t) => {
  const limit = t.mock.fn(async () => ({ success: true }));
  workerEnv.RL_VISIT = { limit };
  await send(undefined, { origin: 'https://evil.example' });
  assert.equal(limit.mock.callCount(), 0);
});

test('maintenance: nothing saved', async () => {
  for (const on of ['1', 'true', 'ON']) {
    process.env.MAINTENANCE_MODE = on;
    await send();
  }
  assert.equal(rows().length, 0);
});

// Each has days of its own: the daily work is once a day.
const dayHasRun = () => db.activityDay.rows.length === 1;

test('a counted visit runs the daily work', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-03-01T12:00:00Z') });
  await send();
  assert.ok(dayHasRun());
});

test('the daily work runs with counting off too', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-03-02T12:00:00Z') });
  process.env.ANALYTICS_OFF = '1';
  await send();
  assert.ok(dayHasRun());
});

test('maintenance and other sites don’t run the daily work', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-03-04T12:00:00Z') });
  await send(undefined, { origin: 'https://evil.example' });
  process.env.MAINTENANCE_MODE = '1';
  await send();
  assert.equal(db.activityDay.rows.length, 0);
});

test('bots, refused and rate-limited requests don’t run the daily work', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-03-03T12:00:00Z') });
  await send(undefined, { 'user-agent': 'curl/8' });
  await send(undefined, { 'sec-gpc': '1' });
  await send('not json');
  await send(sized(4000));
  cookie.token = { role: 'ADMIN' };
  await send();
  cookie.token = null;
  workerEnv.RL_VISIT = { limit: async () => ({ success: false }) };
  await send();
  assert.equal(db.activityDay.rows.length, 0);
});

const visitorToday = () => visitorCode({ ip: IP, userAgent: UA, day: ukDay() });
const visited = async (extra) =>
  db.pageVisit.create({ data: { day: dayDate(ukDay()), visitor: await visitorToday(), page: '/', referrer: null, source: null, medium: null, campaign: null, ...extra } });
async function joined(headers) {
  await saveWebJoin(request({ path: '/api/register', headers }));
  await settled();
  return db.webJoin.rows.map(({ id, createdAt, ...row }) => row);
}
const nothingKnown = () => ({ day: dayDate(ukDay()), referrer: null, source: null, medium: null, campaign: null });

test('joined: the source of that visitor’s visit today that has one', async () => {
  await visited({ referrer: 'example.com' });
  await visited({ referrer: 'instagram.com', source: 'instagram', medium: 'bio', campaign: 'launch' });
  assert.deepEqual(await joined(), [{ day: dayDate(ukDay()), referrer: 'instagram.com', source: 'instagram', medium: 'bio', campaign: 'launch' }]);
});

test('joined: without a source, the referrer', async () => {
  await visited();
  await visited({ referrer: 'example.com' });
  assert.deepEqual(await joined(), [{ ...nothingKnown(), referrer: 'example.com' }]);
});

test('joined: the most seen source, and its campaign, not another’s', async () => {
  await visited({ source: 'facebook', campaign: 'x' });
  await visited({ source: 'poster' });
  await visited({ source: 'poster' });
  assert.deepEqual(await joined(), [{ ...nothingKnown(), source: 'poster' }]);
});

test('joined: the source, medium and campaign of one visit', async () => {
  for (const [medium, campaign] of [['bio', null], ['bio', null], ['story', 'launch']]) await visited({ source: 'instagram', medium, campaign });
  await visited({ referrer: 'example.com', campaign: 'other-one' });
  assert.deepEqual(await joined(), [{ ...nothingKnown(), source: 'instagram', medium: 'story', campaign: 'launch' }]);
});

test('joined: a campaign with no source or referrer is kept', async () => {
  await visited({ campaign: 'launch' });
  assert.deepEqual(await joined(), [{ ...nothingKnown(), campaign: 'launch' }]);
});

test('joined: with no visit of their own today, only the date', async () => {
  await visited({ source: 'poster', visitor: 'someone-else' });
  await visited({ source: 'story', day: dayDate('2026-01-01') });
  assert.deepEqual(await joined(), [nothingKnown()]);
});

test('joined: no visitor code is kept', async () => {
  await visited({ source: 'poster' });
  await joined();
  assert.ok(!JSON.stringify(db.webJoin.rows).includes(await visitorToday()));
});

test('joined: with Sec-GPC, only the date, and no visit is looked up', async (t) => {
  await visited({ source: 'poster' });
  const find = t.mock.method(db.pageVisit, 'findMany');
  workerEnv.VISIT_SALT = { get: t.mock.fn(), put: t.mock.fn() };
  assert.deepEqual(await joined({ 'sec-gpc': '1' }), [nothingKnown()]);
  // Nor is a visitor code worked out, which would ask for the day's value.
  assert.deepEqual([find.mock.callCount(), workerEnv.VISIT_SALT.get.mock.callCount()], [0, 0]);
});

test('joined: nothing with counting off', async () => {
  process.env.ANALYTICS_OFF = '1';
  assert.deepEqual(await joined(), []);
});

test('joined: doesn’t wait for the database', async (t) => {
  let release;
  t.mock.method(db.pageVisit, 'findMany', () => new Promise((resolve) => (release = resolve)));
  await saveWebJoin(request());
  assert.equal(db.webJoin.rows.length, 0);
  while (!release) await new Promise((resolve) => setImmediate(resolve));
  t.mock.restoreAll();
  release([]);
  await settled();
  assert.equal(db.webJoin.rows.length, 1);
});

const details = (handle) => ({
  email: `${handle}@example.com`,
  password: 'a long enough password',
  hasInstagram: true,
  instagramHandle: handle,
  firstName: 'New',
  lastName: 'Gent',
  shareFirstName: true,
  profilePhotoUrl: 'pinstripe:1',
  profilePhotoOriginalUrl: 'pinstripe:1',
  termsConsentCulture: true,
  termsSafeSpace: true,
  termsNoHate: true,
  termsPrivacy: true,
  termsGuidelines: true,
  photoNoticeAgreed: true,
  ageConfirmed: true
});
async function signUp(handle, headers) {
  const res = await register(request({ path: '/api/register', body: JSON.stringify(details(handle)), headers }));
  await settled();
  return res.status;
}

test('signing up on the website adds a "joined"', async () => {
  await visited({ source: 'poster' });
  assert.equal(await signUp('websitegent'), 201);
  assert.deepEqual(db.webJoin.rows.map((row) => row.source), ['poster']);
});

test('signing up in the app adds none', async () => {
  assert.equal(await signUp('appgent', { 'x-mg-client': 'app' }), 201);
  assert.equal(db.webJoin.rows.length, 0);
});

test('a refused sign-up adds none', async () => {
  await signUp('twice');
  db.webJoin.rows.length = 0;
  assert.equal(await signUp('twice'), 409);
  assert.equal(db.webJoin.rows.length, 0);
});

test('registering still answers 201 when noting it fails', async (t) => {
  t.mock.method(db.webJoin, 'create', async () => {
    throw new Error('no such table');
  });
  assert.equal(await signUp('unluckygent'), 201);
});
