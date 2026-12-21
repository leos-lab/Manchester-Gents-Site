import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { firstLink, imageVersion, previewImagePath } from '../src/links.js';
import { createPreviewClient, parseWebsiteUrl } from '../src/previewClient.js';

test('firstLink: a bare address gets https:// and loses trailing punctuation', () => {
  assert.equal(firstLink('see manchestergents.com/events/x.'), 'https://manchestergents.com/events/x');
  assert.equal(firstLink('(www.mcr.gent/a?b=1)!'), 'https://www.mcr.gent/a?b=1');
  assert.equal(firstLink('“manchestergents.co.uk”'), 'https://manchestergents.co.uk');
});

test('firstLink: no link, nothing', () => {
  assert.equal(firstLink('no links'), null);
  assert.equal(firstLink(''), null);
  assert.equal(firstLink(null), null);
  assert.equal(firstLink(undefined), null);
  assert.equal(firstLink('version 1.2 is out'), null);
});

test('firstLink: the first of several, scheme kept as written', () => {
  assert.equal(firstLink('a https://a.com b https://b.com'), 'https://a.com');
  assert.equal(firstLink('old http://example.org/x, new'), 'http://example.org/x');
});

test('firstLink: an email address is not a link, but a link after one is', () => {
  assert.equal(firstLink('mail leo@manchestergents.com'), null);
  assert.equal(firstLink('mail leo@manchestergents.com or see mcr.gent.london/x'), 'https://mcr.gent.london/x');
});

test('previewImagePath: the website’s picture address and version (first 12 hex of SHA-256 of the picture URL)', () => {
  const v = createHash('sha256').update('https://example.com/a.jpg').digest('hex').slice(0, 12);
  assert.equal(v, '276a1ac00ba4');
  assert.equal(imageVersion('https://example.com/a.jpg'), v);
  assert.equal(previewImagePath('lp1', 'https://example.com/a.jpg'), `/api/v1/link-preview/lp1/image?v=${v}`);
  assert.equal(previewImagePath('lp1', null), null);
  assert.equal(imageVersion(null), null);
});

test('parseWebsiteUrl: https, or http only on localhost; nothing else', () => {
  assert.equal(parseWebsiteUrl('https://dev.manchestergents.com'), 'https://dev.manchestergents.com');
  assert.equal(parseWebsiteUrl('https://dev.manchestergents.com/'), 'https://dev.manchestergents.com');
  assert.equal(parseWebsiteUrl('http://localhost:3000'), 'http://localhost:3000');
  assert.equal(parseWebsiteUrl('http://127.0.0.1:3000'), 'http://127.0.0.1:3000');
  for (const bad of ['http://dev.manchestergents.com', 'ftp://x.com', 'https://user:pw@x.com', 'not a url', '', undefined, 'http://192.168.68.27']) {
    assert.equal(parseWebsiteUrl(bad), null, String(bad));
  }
});

function fakeFetch(respond) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return respond(url, init);
  };
  fn.calls = calls;
  return fn;
}
const json = (status, body) => ({ status, json: async () => (typeof body === 'string' ? JSON.parse(body) : body) });
const quiet = { warn() {}, error() {} };
const PREVIEW = { id: 'lp1', url: 'https://a.com', kind: 'web', title: 'A', description: null, siteName: null, hasImage: false, imageVersion: null };

test('previewClient: POSTs the link to the website with the secret, 8 s timeout, no redirects', async () => {
  const fetch = fakeFetch(() => json(200, { preview: PREVIEW }));
  const request = createPreviewClient({ websiteUrl: 'https://dev.manchestergents.com', secret: 's3cret', fetch, log: quiet });
  assert.deepEqual(await request('https://a.com'), PREVIEW);
  const [{ url, init }] = fetch.calls;
  assert.equal(url, 'https://dev.manchestergents.com/api/internal/link-preview');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer s3cret');
  assert.equal(init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(init.body), { url: 'https://a.com' });
  assert.equal(init.redirect, 'error');
  assert.ok(init.signal instanceof AbortSignal);
});

test('previewClient: anything but a 200 with a preview is null, and it never throws or logs the secret', async () => {
  const logged = [];
  const log = { warn: (...a) => logged.push(a.join(' ')), error: (...a) => logged.push(a.join(' ')) };
  const answers = [
    () => json(200, { preview: null }),
    () => json(401, { error: 'Not allowed.' }),
    () => json(503, { error: 'x' }),
    () => json(500, { preview: PREVIEW }),
    () => json(200, '{not json'),
    () => json(200, { preview: { title: 'no id' } }),
    () => json(200, null),
    () => {
      throw new Error('network down s3cret');
    },
    () => {
      throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    }
  ];
  for (const [i, answer] of answers.entries()) {
    const request = createPreviewClient({ websiteUrl: 'https://x.com', secret: 's3cret', fetch: fakeFetch(answer), log });
    assert.equal(await request('https://a.com'), null, `answer ${i}`);
  }
  assert.ok(logged.length > 0, 'failures are logged');
  assert.ok(
    logged.every((line) => !line.includes('s3cret')),
    'the secret is never logged'
  );
});

test('previewClient: a website that never answers times out', async () => {
  const fetch = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
  const request = createPreviewClient({ websiteUrl: 'https://x.com', secret: 's', fetch, log: quiet, timeoutMs: 20 });
  // AbortSignal.timeout's timer doesn't keep the process alive on its own.
  const keepAlive = setTimeout(() => {}, 5000);
  try {
    assert.equal(await request('https://a.com'), null);
  } finally {
    clearTimeout(keepAlive);
  }
});
