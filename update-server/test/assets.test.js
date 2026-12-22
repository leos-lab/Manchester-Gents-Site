// GET /assets/<key>: files streamed from storage, and nothing outside assets/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import net from 'node:net';
import { fakeStorage, startServer } from './helpers.js';

const bytes = crypto.randomBytes(300_000); // bigger than one chunk
const KEY = crypto.createHash('sha256').update(bytes).digest('base64url');

for (const streams of [false, true]) {
  test(`streams an asset with its type and a year-long immutable cache (${streams ? 'stream' : 'bytes'} body)`, async () => {
    const storage = fakeStorage({ streams });
    storage.set(`assets/${KEY}`, bytes, { contentType: 'image/png' });
    const srv = await startServer({ storage });
    try {
      const res = await fetch(`${srv.base}/assets/${KEY}`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'image/png');
      assert.equal(res.headers.get('cache-control'), 'public, max-age=31536000, immutable');
      assert.equal(Number(res.headers.get('content-length')), bytes.length);
      assert.ok(Buffer.from(await res.arrayBuffer()).equals(bytes));
    } finally {
      await srv.close();
    }
  });
}

test('HEAD gives the headers without the body', async () => {
  const storage = fakeStorage({ streams: true });
  storage.set(`assets/${KEY}`, bytes, { contentType: 'application/javascript' });
  const srv = await startServer({ storage });
  try {
    const res = await fetch(`${srv.base}/assets/${KEY}`, { method: 'HEAD' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/javascript');
    assert.equal((await res.arrayBuffer()).byteLength, 0);
  } finally {
    await srv.close();
  }
});

test('a missing asset is a 404', async () => {
  const srv = await startServer({ storage: fakeStorage() });
  try {
    assert.equal((await fetch(`${srv.base}/assets/${KEY}`)).status, 404);
  } finally {
    await srv.close();
  }
});

// Raw HTTP, so the client doesn't tidy the path before sending it.
function rawGet(base, path) {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    const sock = net.connect(Number(port), hostname, () => sock.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
    let data = '';
    sock.on('data', (d) => (data += d));
    sock.on('end', () => resolve(Number(/^HTTP\/1\.1 (\d{3})/.exec(data)?.[1])));
    sock.on('error', reject);
  });
}

test('request keys never leave assets/', async () => {
  const storage = fakeStorage();
  // Things an attacker might want: a pointer and an object at the bucket root.
  storage.set('channels/production/ios/x.json', '{"secret":true}');
  storage.set('secret', 'top secret');
  storage.set(`assets/${KEY}`, bytes);
  const seen = [];
  const get = storage.get;
  storage.get = (key) => {
    seen.push(key);
    return get(key);
  };
  const srv = await startServer({ storage });
  try {
    const attempts = [
      '/assets/../secret',
      '/assets/..%2Fsecret',
      '/assets/%2e%2e%2fsecret',
      '/assets/..%2Fchannels%2Fproduction%2Fios%2Fx.json',
      '/assets/../channels/production/ios/x.json',
      `/assets/${KEY}/../../secret`,
      `/assets/${KEY}%00`,
      `/assets/${KEY.slice(0, 42)}.`,
      `/assets/${KEY}x`,
      '/assets/',
      '/assets/a+b/c='
    ];
    for (const path of attempts) {
      const status = await rawGet(srv.base, path);
      assert.ok(status === 400 || status === 404, `${path} -> ${status}`);
    }
  } finally {
    await srv.close();
  }
  for (const key of seen) assert.match(key, /^assets\/[A-Za-z0-9_-]{43}$/, `storage was asked for ${key}`);
});
