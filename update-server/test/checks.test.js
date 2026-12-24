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
    updates: [{ id: PUBLISHED, platform: 'ios', runtimeVersion: RUNTIME, publishedAt: '2026-12-22T10:00:00.000Z', message: 'Fix' }]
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
  const not = ['stats="off"', 'a="b", stats="off"', 'stats="off",a="b"', 'stats=off', 'stats', 'stats="OFF"', 'stats="off', 'stats=?0', '???', 'stats="on", stats="off"'];
  for (const [list, count] of [[counted, 1], [not, 0]]) {
    for (const header of list) {
      const headers = header === undefined ? phone() : phone({ 'expo-extra-params': header });
      const { sent } = await noted([headers, manifest()]);
      assert.equal(sent.length, count, String(header));
    }
  }
});

test('switching statistics off also drops what was waiting to be sent', async () => {
  const { sent } = await noted([phone(), null], [phone({ 'expo-extra-params': 'stats="off"' }), null]);
  assert.equal(sent.length, 0);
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
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(full.sent.map((s) => s.body.checks.length), [2, 2]);
  await full.checks.stop();
  assert.deepEqual(full.sent.map((s) => s.body.checks.length), [2, 2, 1]);

  const timed = make({ everyMs: 10 });
  timed.checks.note(phone(), null);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(timed.sent.length, 1);
  await timed.checks.stop();
});

test('one request at a time to a slow site, never more than `keep` waiting, oldest dropped', async () => {
  let release;
  const held = new Promise((r) => (release = r));
  const m = make({ most: 200, reply: async (n) => (n === 1 && (await held), new Response('{}')) });
  for (let i = 0; i < 200; i++) m.checks.note(phone({ 'eas-client-id': id(i) }), null);
  await new Promise((r) => setTimeout(r, 10));
  for (let i = 200; i < 1700; i++) m.checks.note(phone({ 'eas-client-id': id(i) }), null);
  await new Promise((r) => setTimeout(r, 10));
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

test('a request is given up after the time limit', async () => {
  const hang = (n, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
  const m = make({ reply: hang, timeoutMs: 20 });
  m.checks.note(phone(), null);
  const keepAlive = setTimeout(() => {}, 1000);
  await m.checks.flush();
  clearTimeout(keepAlive);
  assert.match(m.logged[0], /TimeoutError/);
  await m.checks.stop();
});

test('stop() gives up on a hanging site within its limit', async () => {
  const m = make({ reply: () => new Promise(() => {}), stopMs: 50 });
  m.checks.note(phone(), null);
  const start = Date.now();
  await m.checks.stop();
  assert.ok(Date.now() - start < 1000);
  assert.equal(m.sent[0].init.signal.aborted, true);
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
  const real = (url) => createChecks({ targets: { production: { url, secret: SECRET } }, most: 1, stopMs: 20, log: { error() {} } });

  for (const pointer of [manifest(), directive(), { current: null }]) {
    const plain = await startServer({ storage: storageWith(pointer) });
    const expected = await rawReply(plain.base, phone());
    await plain.close();
    for (const checks of [real(hanging.url), real(failing.url), real(gone.url), throwing]) {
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
