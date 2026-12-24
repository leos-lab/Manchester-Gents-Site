// Noting which update each copy of the app is on (src/checks.js). The phone's
// reply must never depend on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createChecks, targetsFromEnv } from '../src/checks.js';
import { pointerKey } from '../src/keys.js';
import { RUNTIME, fakeStorage, startServer, updateHeaders } from './helpers.js';

const SECRET = 'test-secret-production';
// As the phones send them: the install ID is upper case on iPhone, the update IDs lower case on both.
const INSTALL = '7A1F0C3E-9B2D-4E55-8C11-0A9D4F6B2E10';
const PUBLISHED = '5b0c4a6e-0000-4000-8000-000000000001';
const EMBEDDED = '5b0c4a6e-0000-4000-8000-00000000000e';
const OLD = '5b0c4a6e-0000-4000-8000-00000000000a';
const URL_PROD = 'https://site.test';

const phone = (over = {}) =>
  updateHeaders({ 'eas-client-id': INSTALL, 'expo-current-update-id': OLD, 'expo-embedded-update-id': EMBEDDED, ...over });
const manifest = (over = {}) => ({ current: { kind: 'manifest', id: PUBLISHED, createdAt: '2026-12-22T10:00:00.000Z', body: '{}', message: 'Fix', ...over } });
const directive = () => ({ current: { kind: 'directive', id: OLD, createdAt: '2026-12-23T10:00:00.000Z', body: '{}', message: '' } });
const codeFor = (id, secret = SECRET) => crypto.createHmac('sha256', secret).update(id.toLowerCase()).digest('base64url');
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUR = 3_600_000;
// Lets whatever a send has queued up run, without waiting on the clock.
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

// createChecks with a stand-in for fetch that keeps what was posted.
function make({ reply = () => new Response('{"ok":true}'), ...options } = {}) {
  const sent = [];
  const logged = [];
  const log = { error: (...a) => logged.push(a.join(' ')), warn: (...a) => logged.push(a.join(' ')) };
  const fetchImpl = async (url, init) => {
    sent.push({ url, init, body: JSON.parse(init.body) });
    return reply(sent.length, init);
  };
  const checks = createChecks({ targets: { production: { url: URL_PROD, secret: SECRET } }, fetchImpl, everyMs: 60_000, log, ...options });
  return { checks, sent, logged };
}

async function noted(...calls) {
  const m = make();
  for (const [headers, pointer] of calls) m.checks.note(headers, pointer);
  await m.checks.flush();
  await m.checks.stop();
  return m;
}

test('posts the agreed body, with a one-way code and never the install ID', async () => {
  const { sent } = await noted([phone(), manifest()]);
  assert.equal(sent.length, 1);
  const [{ url, init, body }] = sent;
  assert.equal(url, 'https://site.test/api/internal/app-checks');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.authorization, `Bearer ${SECRET}`);
  assert.equal(init.headers['content-type'], 'application/json');
  assert.equal(init.redirect, 'error');
  assert.deepEqual(body, {
    checks: [{ install: codeFor(INSTALL), platform: 'ios', runtimeVersion: RUNTIME, updateId: OLD, builtIn: false, onLatest: false, failed: [] }],
    updates: [{ id: PUBLISHED, platform: 'ios', runtimeVersion: RUNTIME, publishedAt: '2026-12-22T10:00:00.000Z', message: 'Fix' }],
    off: []
  });
  assert.equal(body.checks[0].install.length, 43);
  assert.ok(!init.body.toLowerCase().includes(INSTALL.toLowerCase()));
});

test('builtIn and onLatest', async () => {
  const cases = [
    [phone({ 'expo-current-update-id': PUBLISHED }), manifest(), false, true],
    [phone({ 'expo-current-update-id': EMBEDDED }), manifest(), true, false],
    [phone({ 'expo-current-update-id': EMBEDDED }), null, true, true],
    [phone({ 'expo-current-update-id': EMBEDDED }), { current: null }, true, true],
    [phone({ 'expo-current-update-id': EMBEDDED }), directive(), true, true],
    [phone(), null, false, false],
    [phone(), directive(), false, false]
  ];
  for (const [headers, pointer, builtIn, onLatest] of cases) {
    const { sent } = await noted([headers, pointer]);
    const [check] = sent[0].body.checks;
    assert.deepEqual([check.builtIn, check.onLatest], [builtIn, onLatest], JSON.stringify([headers['expo-current-update-id'], pointer?.current?.kind]));
    assert.equal(sent[0].body.updates.length, pointer?.current?.kind === 'manifest' ? 1 : 0);
  }
});

test('no current or embedded ID: null, not built in', async () => {
  const headers = phone();
  delete headers['expo-current-update-id'];
  delete headers['expo-embedded-update-id'];
  const { sent } = await noted([headers, null]);
  const [check] = sent[0].body.checks;
  assert.deepEqual([check.updateId, check.builtIn, check.onLatest], [null, false, false]);
});

test('failed update IDs come from the structured list, as both platforms write it', async () => {
  const cases = [
    [`"${OLD}"`, [OLD]],
    [`"${OLD}", "${PUBLISHED}"`, [OLD, PUBLISHED]],
    [`"${OLD.toUpperCase()}","${OLD}", "not-an-id"`, [OLD]],
    [OLD, []],
    [`"${OLD}", `, []],
    [`"${OLD}" nonsense`, []],
    ['', []]
  ];
  for (const [header, failed] of cases) {
    const { sent } = await noted([phone({ 'expo-recent-failed-update-ids': header }), null]);
    assert.deepEqual(sent[0].body.checks[0].failed, failed, header);
  }
});

test('statistics off, or unreadable, is not noted', async () => {
  const counted = [undefined, '', 'other="x"', 'stats="on"', 'statsx="off"', 'note="stats=\\"off\\"", other="y"'];
  const off = ['stats="off"', 'a="b", stats="off"', 'stats="off",a="b"', 'stats="OFF"', 'stats="on", stats="off"'];
  // Not plainly "off", so nothing is deleted for it either.
  const unreadable = ['stats=off', 'stats', 'stats="off', 'stats=?0', '???'];
  for (const [list, expected] of [[counted, [1, 0]], [off, [0, 1]], [unreadable, null]]) {
    for (const header of list) {
      const headers = header === undefined ? phone() : phone({ 'expo-extra-params': header });
      const { sent } = await noted([headers, manifest()]);
      assert.deepEqual(sent[0] ? [sent[0].body.checks.length, sent[0].body.off.length] : null, expected, String(header));
      if (expected) assert.equal(sent[0].body.updates.length, expected[0], String(header));
    }
  }
});

const isOff = { 'expo-extra-params': 'stats="off"' };

test('switching statistics off drops what was waiting to be sent, and has the site forget that copy', async () => {
  const { sent } = await noted([phone(), manifest()], [phone(isOff), manifest()], [phone({ 'eas-client-id': id(2) }), null]);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.off, [codeFor(INSTALL)]);
  assert.deepEqual(sent[0].body.checks.map((each) => each.install), [codeFor(id(2))]);
  assert.deepEqual(sent[0].body.updates, []);
  assert.ok(!sent[0].init.body.toLowerCase().includes(INSTALL.toLowerCase()));
});

test('on again before it was sent: the check goes instead', async () => {
  const { sent } = await noted([phone(isOff), null], [phone(), null]);
  assert.deepEqual([sent[0].body.off, sent[0].body.checks.length], [[], 1]);
});

test('only a phone’s own random ID can say "off": the code made from it can’t', async () => {
  const { sent } = await noted([phone({ ...isOff, 'eas-client-id': codeFor(INSTALL) }), null]);
  assert.equal(sent.length, 0);
});

test('"off" counts towards the hourly limit, so made-up ones can’t flood the site', async () => {
  const m = make({ hourly: 2 });
  for (let n = 0; n < 5; n++) m.checks.note(phone({ ...isOff, 'eas-client-id': id(n) }), null);
  await m.checks.stop();
  assert.deepEqual(m.sent.flatMap((s) => s.body.off), [codeFor(id(0)), codeFor(id(1))]);
});

test('not noted without a real install ID, or for a channel with no target', async () => {
  const noId = phone();
  delete noId['eas-client-id'];
  const { sent } = await noted(
    [noId, manifest()],
    [phone({ 'eas-client-id': 'iphone-of-someone' }), manifest()],
    [phone({ 'eas-client-id': `${INSTALL}, ${INSTALL}` }), manifest()],
    [phone({ 'expo-channel-name': 'uat' }), manifest()]
  );
  assert.equal(sent.length, 0);
});

test('each channel goes to its own site with its own secret and code', async () => {
  const m = make({
    targets: { production: { url: URL_PROD, secret: SECRET }, uat: { url: 'https://uat.site.test/', secret: 'test-secret-uat' }, development: { url: URL_PROD } }
  });
  m.checks.note(phone(), null);
  m.checks.note(phone({ 'expo-channel-name': 'uat' }), null);
  m.checks.note(phone({ 'expo-channel-name': 'development' }), null);
  await m.checks.stop();
  assert.deepEqual(
    m.sent.map((s) => [s.url, s.init.headers.authorization, s.body.checks[0].install]).sort(),
    [
      ['https://site.test/api/internal/app-checks', `Bearer ${SECRET}`, codeFor(INSTALL)],
      ['https://uat.site.test/api/internal/app-checks', 'Bearer test-secret-uat', codeFor(INSTALL, 'test-secret-uat')]
    ]
  );
});

test('one copy checking twice keeps only the latest; each update is listed once', async () => {
  const { sent } = await noted(
    [phone(), manifest()],
    [phone({ 'eas-client-id': id(2) }), manifest()],
    [phone({ 'expo-current-update-id': PUBLISHED }), manifest()],
    [phone({ 'eas-client-id': id(3), 'expo-platform': 'android' }), manifest({ id: OLD, message: 'm'.repeat(600) })]
  );
  const { checks, updates } = sent[0].body;
  assert.equal(checks.length, 3);
  assert.equal(checks.find((c) => c.install === codeFor(INSTALL)).updateId, PUBLISHED);
  assert.deepEqual(updates.map((u) => [u.platform, u.id, u.message.length]), [['ios', PUBLISHED, 3], ['android', OLD, 500]]);
});

test('sends by itself at `most`, in batches no bigger, and on the timer', async () => {
  const full = make({ most: 2 });
  for (let i = 0; i < 5; i++) full.checks.note(phone({ 'eas-client-id': id(i) }), null);
  assert.equal(full.sent.length, 0, 'nothing is sent inside note');
  await settle();
  assert.deepEqual(full.sent.map((s) => s.body.checks.length), [2, 2]);
  await full.checks.stop();
  assert.deepEqual(full.sent.map((s) => s.body.checks.length), [2, 2, 1]);

});

test('sends what is waiting every 30 s', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const m = make({ everyMs: 30_000 });
  m.checks.note(phone(), null);
  t.mock.timers.tick(29_999);
  await settle();
  assert.equal(m.sent.length, 0);
  t.mock.timers.tick(1);
  await settle();
  assert.equal(m.sent.length, 1);
  await m.checks.stop();
});

test('one request at a time to a slow site, never more than `keep` waiting, oldest dropped', async () => {
  let release;
  const held = new Promise((r) => (release = r));
  const m = make({ most: 200, reply: async (n) => (n === 1 && (await held), new Response('{}')) });
  for (let i = 0; i < 200; i++) m.checks.note(phone({ 'eas-client-id': id(i) }), null);
  await settle();
  for (let i = 200; i < 1700; i++) m.checks.note(phone({ 'eas-client-id': id(i) }), null);
  await settle();
  assert.equal(m.sent.length, 1);
  release();
  await m.checks.stop();
  const rest = m.sent.slice(1).flatMap((s) => s.body.checks);
  assert.equal(rest.length, 1000);
  assert.equal(rest[0].install, codeFor(id(700)));
});

test('a failed batch is dropped, not retried, and the log says nothing about its contents', async () => {
  const failures = [
    () => new Response('no', { status: 500 }),
    () => {
      throw new TypeError(`could not reach ${URL_PROD}/api with Bearer ${SECRET}`);
    }
  ];
  for (const reply of failures) {
    const m = make({ reply });
    m.checks.note(phone(), manifest());
    await m.checks.flush();
    await m.checks.flush();
    await m.checks.stop();
    assert.equal(m.sent.length, 1);
    assert.equal(m.logged.length, 1);
    assert.match(m.logged[0], /production/);
    for (const secret of [SECRET, 'site.test', INSTALL, codeFor(INSTALL), OLD]) assert.ok(!m.logged[0].includes(secret), m.logged[0]);
  }
});

const hang = (n, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));

test('a request is given up after the time limit', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const m = make({ reply: hang });
  m.checks.note(phone(), null);
  const flushed = m.checks.flush();
  await settle();
  t.mock.timers.tick(4999);
  assert.equal(m.sent[0].init.signal.aborted, false);
  t.mock.timers.tick(1);
  await flushed;
  assert.match(m.logged[0], /TimeoutError/);
  await m.checks.stop();
});

test('each batch has its own signal, so none is kept once it is done', async () => {
  const m = make();
  for (let i = 0; i < 2; i++) {
    m.checks.note(phone(), null);
    await m.checks.flush();
  }
  assert.notEqual(m.sent[0].init.signal, m.sent[1].init.signal);
  await m.checks.stop();
  assert.equal(m.sent[0].init.signal.aborted, false, 'finished requests are let go');
});

test('stop() gives up on a hanging site within its limit', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const m = make({ reply: hang, timeoutMs: HOUR });
  m.checks.note(phone(), null);
  const stopped = m.checks.stop();
  await settle();
  t.mock.timers.tick(3000);
  await stopped;
  assert.equal(m.sent[0].init.signal.aborted, true);
  m.checks.note(phone(), null);
  await m.checks.flush();
  assert.equal(m.sent.length, 1, 'nothing is sent once stopped');
});

test('after a failed batch the next waits 30 s, however many are waiting', async () => {
  let time = 0;
  const m = make({ most: 2, now: () => time, reply: () => new Response('no', { status: 500 }) });
  const note = async (from, to) => {
    for (let i = from; i < to; i++) m.checks.note(phone({ 'eas-client-id': id(i) }), null);
    await settle();
  };
  await note(0, 2);
  assert.equal(m.sent.length, 1);
  await note(2, 20);
  await m.checks.flush();
  time = 29_999;
  await note(20, 22);
  assert.equal(m.sent.length, 1);
  time = 30_000;
  await note(22, 23);
  assert.equal(m.sent.length, 2);
  await m.checks.stop();
});

test('at most 2,000 checks a channel an hour, with one log line an hour', async () => {
  let time = 1000;
  const m = make({
    now: () => time,
    keep: 5000, // so the hourly limit is what's being counted, not the queue's
    targets: { production: { url: URL_PROD, secret: SECRET }, uat: { url: 'https://uat.site.test', secret: 'test-secret-uat' } }
  });
  const note = (from, to, over) => {
    for (let i = from; i < to; i++) m.checks.note(phone({ 'eas-client-id': id(i), ...over }), null);
  };
  const posted = () => m.sent.splice(0).flatMap((s) => s.body.checks.map((c) => c.install));

  note(0, 1999);
  await m.checks.flush();
  assert.equal(posted().length, 1999);
  note(1999, 2500);
  note(0, 3, { 'expo-channel-name': 'uat' });
  await m.checks.flush();
  assert.equal(posted().length, 1 + 3, 'each channel has its own hour');
  assert.deepEqual(m.logged.filter((l) => /production/.test(l)).length, 1);
  assert.equal(m.logged.length, 1);
  assert.ok(!m.logged[0].includes(SECRET));

  time += HOUR - 1;
  note(3000, 3001);
  await m.checks.flush();
  assert.equal(posted().length, 0);

  time += 1;
  note(3000, 5500);
  await m.checks.flush();
  assert.equal(posted().length, 2000);
  assert.equal(m.logged.length, 2);
  await m.checks.stop();
});

test('past the hourly limit, what is already waiting stays, and "off" still removes it', async () => {
  const m = make({ hourly: 2 });
  m.checks.note(phone({ 'eas-client-id': id(1) }), null);
  m.checks.note(phone({ 'eas-client-id': id(2) }), null);
  m.checks.note(phone({ 'eas-client-id': id(1) }), null);
  m.checks.note(phone({ 'eas-client-id': id(2), 'expo-extra-params': 'stats="off"' }), null);
  await m.checks.stop();
  assert.deepEqual(m.sent.flatMap((s) => s.body.checks.map((c) => c.install)), [codeFor(id(1))]);
});

test('targets from the environment: https, or http on this machine only', () => {
  const logged = [];
  const log = { warn: (line) => logged.push(line) };
  assert.deepEqual(targetsFromEnv({}, log), {});
  assert.deepEqual(targetsFromEnv({ ANALYTICS_URL_UAT: '', ANALYTICS_SECRET_UAT: '' }, log), {});
  assert.equal(logged.length, 0);

  const good = ['https://site.test', 'http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000'];
  for (const url of good) assert.deepEqual(targetsFromEnv({ ANALYTICS_URL_PRODUCTION: url, ANALYTICS_SECRET_PRODUCTION: 's' }, log), { production: { url, secret: 's' } });
  assert.equal(logged.length, 0);

  const bad = [
    ['http://site.test', 's'],
    ['http://localhost.example.com', 's'],
    ['ftp://site.test', 's'],
    ['not a url', 's'],
    ['https://user:password@site.test', 's'],
    ['https://site.test/?token=abc', 's'],
    ['https://site.test', ''],
    ['', 'hidden-value'],
    ['https://site.test', 'two\nlines']
  ];
  for (const [url, secret] of bad) {
    logged.length = 0;
    assert.deepEqual(targetsFromEnv({ ANALYTICS_URL_DEVELOPMENT: url, ANALYTICS_SECRET_DEVELOPMENT: secret }, log), {}, url);
    assert.equal(logged.length, 1, url);
    assert.match(logged[0], /development/);
    assert.doesNotMatch(logged[0], /site\.test|password|token|hidden-value|lines/);
  }
});

test('channels sharing a secret are named at start-up, never the secret', () => {
  const logged = [];
  const env = {
    ANALYTICS_URL_DEVELOPMENT: 'https://dev.site.test',
    ANALYTICS_SECRET_DEVELOPMENT: 'same-value',
    ANALYTICS_URL_UAT: 'https://uat.site.test',
    ANALYTICS_SECRET_UAT: 'other-value',
    ANALYTICS_URL_PRODUCTION: URL_PROD,
    ANALYTICS_SECRET_PRODUCTION: 'same-value'
  };
  const targets = targetsFromEnv(env, { warn: (line) => logged.push(line) });
  assert.deepEqual(Object.keys(targets), ['development', 'uat', 'production']);
  assert.equal(logged.length, 1);
  assert.match(logged[0], /development and production/);
  assert.doesNotMatch(logged[0], /uat|same-value|site\.test/);
});

// ---- with the server ----

const storageWith = (current) => {
  const s = fakeStorage();
  s.set(pointerKey('production', 'ios', RUNTIME), JSON.stringify({ schema: 1, ...current, history: [] }));
  return s;
};

// The reply as it left the server, less what differs on every request anyway.
function rawReply(base, headers) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${base}/manifest`, { headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const boundary = /boundary=(\w+)/.exec(res.headers['content-type'] ?? '')?.[1];
        const clean = (s) => (boundary ? s.replaceAll(boundary, 'BOUNDARY') : s);
        const { date, ...rest } = res.headers;
        resolve({ status: res.statusCode, headers: clean(JSON.stringify(rest)), body: clean(Buffer.concat(chunks).toString('latin1')) });
      });
    });
    req.on('error', reject);
  });
}

async function fakeSite(handler) {
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => {
      server.closeAllConnections();
      return new Promise((r) => server.close(r));
    }
  };
}

test('the reply is the same, and as quick, whatever the site does', async () => {
  let hits = 0;
  const hanging = await fakeSite(() => hits++);
  const failing = await fakeSite((req, res) => (hits++, res.writeHead(500).end()));
  const gone = await fakeSite(() => {});
  await gone.close();
  const throwing = {
    note() {
      throw new Error('broken');
    }
  };
  const real = (url, over) => createChecks({ targets: { production: { url, secret: SECRET } }, most: 1, stopMs: 20, log: { error() {}, warn() {} }, ...over });

  for (const pointer of [manifest(), directive(), { current: null }]) {
    const plain = await startServer({ storage: storageWith(pointer) });
    const expected = await rawReply(plain.base, phone());
    await plain.close();
    // The last but one is past its hourly limit after the first request.
    for (const checks of [real(hanging.url), real(failing.url), real(gone.url), real(failing.url, { hourly: 1 }), throwing]) {
      const srv = await startServer({ storage: storageWith(pointer), checks });
      const start = Date.now();
      for (let i = 0; i < 5; i++) assert.deepEqual(await rawReply(srv.base, phone({ 'eas-client-id': id(i) })), expected);
      assert.ok(Date.now() - start < 1000, `took ${Date.now() - start} ms`);
      await srv.close();
      await checks.stop?.();
    }
  }
  assert.ok(hits > 0, 'the site was really being called');
  await hanging.close();
  await failing.close();
});

test('noted after the reply, and only for a check the server accepted', async () => {
  const calls = [];
  let res;
  const checks = { note: (headers, pointer) => calls.push({ ended: res.writableEnded, channel: headers['expo-channel-name'], kind: pointer?.current?.kind }) };
  const storage = storageWith(manifest());
  const realGet = storage.get;
  storage.get = async (key) => {
    if (key.includes('/uat/')) throw new Error('R2 down');
    return realGet(key);
  };
  const { createApp } = await import('../src/app.js');
  const handle = createApp({ storage, checks, log: { error() {} } });
  const server = http.createServer((req, r) => ((res = r), handle(req, r)));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (path, headers) => (await fetch(base + path, { headers })).arrayBuffer();

  await get('/manifest', phone());
  await get('/manifest', phone({ 'expo-platform': 'android' })); // 204
  await get('/manifest', phone({ 'expo-platform': 'web' })); // 400
  await get('/manifest', phone({ 'expo-channel-name': 'uat' })); // 502
  await get('/health', phone());
  await get(`/assets/${'a'.repeat(43)}`, phone());
  await new Promise((r) => server.close(r));
  assert.deepEqual(calls, [
    { ended: true, channel: 'production', kind: 'manifest' },
    { ended: true, channel: 'production', kind: undefined }
  ]);
});

test('server.js sends what is waiting when the container is stopped', async () => {
  const posted = [];
  // Stands in for both R2 (nothing published) and the site.
  const stub = await fakeSite((req, res) => {
    if (req.method !== 'POST') return res.writeHead(404).end();
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => (posted.push(JSON.parse(body)), res.end('{"ok":true}')));
  });
  const probe = net.createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/server.js', import.meta.url))], {
    env: { PORT: String(port), R2_ENDPOINT: stub.url, R2_ACCESS_KEY_ID: 'x', R2_SECRET_ACCESS_KEY: 'x', ANALYTICS_URL_PRODUCTION: stub.url, ANALYTICS_SECRET_PRODUCTION: SECRET }
  });
  try {
    await once(child.stdout, 'data');
    assert.equal((await fetch(`http://127.0.0.1:${port}/manifest`, { headers: phone() })).status, 204);
    assert.equal(posted.length, 0);
    child.kill('SIGTERM');
    const [code] = await once(child, 'exit');
    assert.equal(code, 0);
    assert.equal(posted[0].checks[0].install, codeFor(INSTALL));
  } finally {
    child.kill('SIGKILL');
    await stub.close();
  }
});
