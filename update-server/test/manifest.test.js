// GET /manifest: the Expo Updates protocol v1 answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointerKey } from '../src/keys.js';
import { RUNTIME, fakeStorage, parseMultipart, startServer, updateHeaders } from './helpers.js';

// Deliberately odd JSON (spacing, key order, non-ASCII): the server must send
// the stored text byte for byte, or the signature won't match on the phone.
const BODY =
  '{"id":"5b0c4a6e-0000-4000-8000-000000000001", "createdAt":"2026-12-22T10:00:00.000Z","runtimeVersion":"' +
  RUNTIME +
  '","metadata":{"message":"Café fix — “quotes”"},"assets":[]}';
const SIGNATURE = 'sig="dGhpcyBpcyBub3QgYSByZWFsIHNpZ25hdHVyZQ+/=", keyid="main", alg="rsa-v1_5-sha256"';

const entry = (over = {}) => ({
  kind: 'manifest',
  id: 'u1',
  createdAt: '2026-12-22T10:00:00.000Z',
  body: BODY,
  signature: SIGNATURE,
  message: '',
  urgent: false,
  ...over
});

function storageWith(pointers) {
  const s = fakeStorage();
  for (const [[channel, platform, runtime], current] of pointers) {
    s.set(pointerKey(channel, platform, runtime), JSON.stringify({ schema: 1, current, history: [] }), { contentType: 'application/json' });
  }
  return s;
}

async function withServer(storage, fn) {
  const srv = await startServer({ storage });
  try {
    await fn(srv.base);
  } finally {
    await srv.close();
  }
}

test('serves the current update as multipart/mixed with the protocol headers', async () => {
  await withServer(storageWith([[['production', 'ios', RUNTIME], entry()]]), async (base) => {
    const res = await fetch(`${base}/manifest`, { headers: updateHeaders() });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('expo-protocol-version'), '1');
    assert.equal(res.headers.get('expo-sfv-version'), '0');
    assert.equal(res.headers.get('cache-control'), 'private, max-age=0');
    assert.match(res.headers.get('content-type'), /^multipart\/mixed; boundary=[0-9a-f]{32}$/);
    const raw = Buffer.from(await res.arrayBuffer());
    assert.equal(Number(res.headers.get('content-length')), raw.length);
    const parts = parseMultipart(res.headers.get('content-type'), raw.toString('utf8'));
    assert.equal(parts.length, 1);
    const [part] = parts;
    assert.equal(part.headers['content-disposition'], 'form-data; name="manifest"');
    assert.equal(part.headers['content-type'], 'application/json; charset=utf-8');
    assert.equal(part.body, BODY, 'manifest bytes are passed through unchanged');
    assert.equal(part.headers['expo-signature'], SIGNATURE, 'signature is passed through unchanged');
    // CRLF framing exactly as multipart wants it.
    const boundary = res.headers.get('content-type').split('boundary=')[1];
    assert.ok(raw.toString('utf8').startsWith(`--${boundary}\r\ncontent-disposition: form-data; name="manifest"\r\n`));
    assert.ok(raw.toString('utf8').endsWith(`\r\n--${boundary}--\r\n`));
  });
});

test('204 with the protocol headers when nothing is published', async () => {
  await withServer(fakeStorage(), async (base) => {
    const res = await fetch(`${base}/manifest`, { headers: updateHeaders() });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('expo-protocol-version'), '1');
    assert.equal(res.headers.get('expo-sfv-version'), '0');
    assert.equal(res.headers.get('cache-control'), 'private, max-age=0');
    assert.equal((await res.arrayBuffer()).byteLength, 0);
  });
});

test('204 when a pointer exists but has no current entry', async () => {
  await withServer(storageWith([[['production', 'ios', RUNTIME], null]]), async (base) => {
    const res = await fetch(`${base}/manifest`, { headers: updateHeaders() });
    assert.equal(res.status, 204);
  });
});

test('a roll-back directive goes out as a signed "directive" part', async () => {
  const body = '{"type":"rollBackToEmbedded","parameters":{"commitTime":"2026-12-22T11:00:00.000Z"}}';
  const signature = 'sig="ZGlyZWN0aXZl", keyid="main", alg="rsa-v1_5-sha256"';
  await withServer(storageWith([[['uat', 'android', RUNTIME], entry({ kind: 'directive', body, signature })]]), async (base) => {
    const res = await fetch(`${base}/manifest`, { headers: updateHeaders({ 'expo-platform': 'android', 'expo-channel-name': 'uat' }) });
    assert.equal(res.status, 200);
    const [part, ...rest] = parseMultipart(res.headers.get('content-type'), await res.text());
    assert.equal(rest.length, 0);
    assert.equal(part.headers['content-disposition'], 'form-data; name="directive"');
    assert.equal(part.body, body);
    assert.equal(part.headers['expo-signature'], signature);
  });
});

test('channels, platforms and runtime versions are kept apart', async () => {
  const OTHER = 'bb748112b5094a1e8baebffed0c3f09826837a23';
  const storage = storageWith([
    [['production', 'ios', RUNTIME], entry({ body: '{"which":"prod-ios"}' })],
    [['uat', 'ios', RUNTIME], entry({ body: '{"which":"uat-ios"}' })],
    [['development', 'ios', RUNTIME], entry({ body: '{"which":"dev-ios"}' })],
    [['production', 'android', RUNTIME], entry({ body: '{"which":"prod-android"}' })],
    [['production', 'ios', OTHER], entry({ body: '{"which":"prod-ios-other"}' })]
  ]);
  await withServer(storage, async (base) => {
    const which = async (over) => {
      const res = await fetch(`${base}/manifest`, { headers: updateHeaders(over) });
      if (res.status === 204) return 204;
      return JSON.parse(parseMultipart(res.headers.get('content-type'), await res.text())[0].body).which;
    };
    assert.equal(await which({}), 'prod-ios');
    assert.equal(await which({ 'expo-channel-name': 'uat' }), 'uat-ios');
    assert.equal(await which({ 'expo-channel-name': 'development' }), 'dev-ios');
    assert.equal(await which({ 'expo-platform': 'android' }), 'prod-android');
    assert.equal(await which({ 'expo-runtime-version': OTHER }), 'prod-ios-other');
    assert.equal(await which({ 'expo-platform': 'android', 'expo-channel-name': 'uat' }), 204);
    assert.equal(await which({ 'expo-runtime-version': 'cc748112b5094a1e8baebffed0c3f09826837a23' }), 204);
  });
});

test('bad or missing headers get 400 and never touch storage', async () => {
  const storage = fakeStorage();
  await withServer(storage, async (base) => {
    const bad = [
      { 'expo-platform': 'web' },
      { 'expo-platform': '' },
      { 'expo-runtime-version': '' },
      { 'expo-runtime-version': '../../assets/x' },
      { 'expo-runtime-version': 'a/b' },
      { 'expo-runtime-version': '1..2' },
      { 'expo-runtime-version': 'x'.repeat(200) },
      { 'expo-channel-name': 'staging' },
      { 'expo-channel-name': '' },
      { 'expo-protocol-version': '0' },
      { 'expo-protocol-version': '' }
    ];
    for (const over of bad) {
      const headers = updateHeaders(over);
      for (const [k, v] of Object.entries(headers)) if (v === '') delete headers[k];
      const res = await fetch(`${base}/manifest`, { headers });
      assert.equal(res.status, 400, JSON.stringify(over));
      await res.text();
    }
  });
  assert.equal(storage.calls.get, 0);
});

test('only GET and HEAD; /health answers; unknown paths 404', async () => {
  await withServer(fakeStorage(), async (base) => {
    assert.equal((await fetch(`${base}/manifest`, { method: 'POST', headers: updateHeaders() })).status, 405);
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.text()).trim(), 'ok');
    assert.equal((await fetch(`${base}/`)).status, 404);
    assert.equal((await fetch(`${base}/channels/production/ios/${RUNTIME}.json`)).status, 404);
  });
});

test('a storage failure is a 502, not a crash, and is not cached', async () => {
  const storage = storageWith([[['production', 'ios', RUNTIME], entry()]]);
  const realGet = storage.get;
  let failing = true;
  storage.get = async (key) => {
    if (failing) throw new Error('R2 down');
    return realGet(key);
  };
  await withServer(storage, async (base) => {
    assert.equal((await fetch(`${base}/manifest`, { headers: updateHeaders() })).status, 502);
    failing = false;
    assert.equal((await fetch(`${base}/manifest`, { headers: updateHeaders() })).status, 200);
  });
});
