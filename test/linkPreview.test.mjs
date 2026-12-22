// Unit tests for lib/linkPreview.js (npm run test:unit). No database and no
// real network: fetch and the store are stubs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normaliseUrl,
  isBlockedHost,
  safeUrl,
  parsePreview,
  getPreview,
  fetchPreviewImage,
  ownPagePreview,
  isOwnHost,
  previewForClient,
  secretMatches,
  isMemberPreviewUrl,
  forgetMemberPreviews
} from '../lib/linkPreview.js';

// ---------- normaliseUrl ----------

test('normaliseUrl: lower-case host, no fragment, no tracking parameters', () => {
  assert.equal(normaliseUrl('HTTPS://Example.com/a?utm_source=x&b=1#top'), 'https://example.com/a?b=1');
  assert.equal(normaliseUrl('https://example.com/a?fbclid=abc'), 'https://example.com/a');
  assert.equal(normaliseUrl('https://www.instagram.com/p/xyz/?igshid=123&utm_medium=copy'), 'https://www.instagram.com/p/xyz/');
  assert.equal(normaliseUrl('  http://Example.COM  '), 'http://example.com/');
  // Untouched query strings stay exactly as written.
  assert.equal(normaliseUrl('https://example.com/search?q=a+b&x=%20'), 'https://example.com/search?q=a+b&x=%20');
});

test('normaliseUrl: null for anything that is not http(s)', () => {
  assert.equal(normaliseUrl('javascript:alert(1)'), null);
  assert.equal(normaliseUrl('ftp://example.com/file'), null);
  assert.equal(normaliseUrl('data:text/html,<b>hi</b>'), null);
  assert.equal(normaliseUrl('not a url'), null);
  assert.equal(normaliseUrl(''), null);
  assert.equal(normaliseUrl(null), null);
  assert.equal(normaliseUrl(42), null);
});

// ---------- isBlockedHost ----------

test('isBlockedHost: local names and private, loopback and link-local addresses', () => {
  for (const host of [
    'localhost',
    '192.168.68.27',
    '10.1.2.3',
    '172.16.0.1',
    '127.0.0.1',
    '169.254.1.1',
    '100.64.0.1',
    '[::1]',
    '::ffff:192.168.1.1',
    'fd00::1',
    'nas.local'
  ]) {
    assert.equal(isBlockedHost(host), true, host);
  }
  for (const host of ['example.com', '8.8.8.8']) {
    assert.equal(isBlockedHost(host), false, host);
  }
});

test('isBlockedHost: more local forms', () => {
  for (const host of [
    'LOCALHOST',
    'localhost.',
    'app.localhost',
    'router.lan',
    'db.internal',
    'printer', // a single label resolves through local search domains
    '0.0.0.0',
    '0.1.2.3',
    '172.31.255.255',
    '100.127.255.255',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '[::]',
    '::1',
    'fe80::1',
    'fc00::1',
    'ff02::1',
    '[::ffff:192.168.1.1]',
    '::ffff:c0a8:101', // 192.168.1.1 in hex groups (how URL writes it)
    '::ffff:7f00:1',
    '64:ff9b::a00:1', // NAT64 for 10.0.0.1
    '2002:c0a8:101::1', // 6to4 for 192.168.1.1
    'fe80::1%25en0',
    '',
    null
  ]) {
    assert.equal(isBlockedHost(host), true, String(host));
  }
  for (const host of ['www.manchestergents.com', '1.1.1.1', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111', '[2a00:1450:4009:81f::200e]', '::ffff:8.8.8.8']) {
    assert.equal(isBlockedHost(host), false, host);
  }
});

test('isBlockedHost: decimal, hex and octal IPv4 forms are their real address', () => {
  for (const host of ['3232235777', '0xC0A80001', '0300.0250.0.1', '127.1', '0x7f.1', '017700000001', '0', '10.1']) {
    assert.equal(isBlockedHost(host), true, host);
  }
  assert.equal(isBlockedHost('134744072'), false); // 8.8.8.8
});

test('safeUrl: http(s) on the default ports, no credentials, no local hosts', () => {
  assert.equal(safeUrl('https://example.com/a')?.href, 'https://example.com/a');
  assert.equal(safeUrl('http://example.com:80/')?.href, 'http://example.com/');
  assert.ok(safeUrl('https://example.com:443/'));
  assert.equal(safeUrl('http://example.com:8080/'), null);
  assert.equal(safeUrl('http://user:pass@example.com/'), null);
  assert.equal(safeUrl('http://user@example.com/'), null);
  assert.equal(safeUrl('ftp://example.com/'), null);
  assert.equal(safeUrl('javascript:alert(1)'), null);
  // new URL() turns these into dotted addresses; the guard must still catch them.
  for (const raw of [
    'http://3232235777/',
    'http://0xC0A80001/',
    'http://0300.0250.0.1/',
    'http://127.1/',
    'http://[::ffff:192.168.1.1]/',
    'http://[::ffff:7f00:1]/',
    'http://[::1]/',
    'http://localhost/',
    'http://192.168.68.27/',
    'http://10.0.0.1/'
  ]) {
    assert.equal(safeUrl(raw), null, raw);
  }
});

// ---------- parsePreview ----------

const page = (head, body = '') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;

test('parsePreview: Open Graph tags first', () => {
  const html = page(`
    <title>Fallback title</title>
    <meta property="og:title" content="The &amp; Night &#39;24 &quot;Best&quot;">
    <meta property="og:description" content="  Drinks,
      good   company &hellip; &#x2014; &lt;b&gt;bold&lt;/b&gt; ">
    <meta property="og:site_name" content="Example Site">
    <meta property="og:image" content="https://cdn.example.com/card.jpg">
  `);
  assert.deepEqual(parsePreview(html, 'https://example.com/page'), {
    title: 'The & Night \'24 "Best"',
    description: 'Drinks, good company … — bold',
    siteName: 'Example Site',
    imageUrl: 'https://cdn.example.com/card.jpg'
  });
});

test('parsePreview: Twitter tags, then <title>; content before property; single quotes', () => {
  const twitter = page(`<meta content='Tweet title' name='twitter:title'><meta name="twitter:description" content="Tweet text"><meta name="twitter:image" content="/t.png">`);
  assert.deepEqual(parsePreview(twitter, 'https://www.example.com/a/b'), {
    title: 'Tweet title',
    description: 'Tweet text',
    siteName: 'example.com',
    imageUrl: 'https://www.example.com/t.png'
  });
  const plain = page('<title>\n  Just a  <b>title</b> \n</title><meta name="description" content="Plain description">');
  assert.deepEqual(parsePreview(plain, 'https://example.com/'), {
    title: 'Just a title',
    description: 'Plain description',
    siteName: 'example.com',
    imageUrl: null
  });
});

test('parsePreview: resolves a relative og:image against the page URL', () => {
  const html = page('<meta property="og:title" content="T"><meta property="og:image" content="/img.jpg">');
  assert.equal(parsePreview(html, 'https://example.com/news/story')?.imageUrl, 'https://example.com/img.jpg');
  const rel = page('<meta property="og:title" content="T"><meta property="og:image" content="img.jpg">');
  assert.equal(parsePreview(rel, 'https://example.com/news/story')?.imageUrl, 'https://example.com/news/img.jpg');
});

test('parsePreview: drops an image on a local address or another scheme', () => {
  const local = page('<meta property="og:title" content="T"><meta property="og:image" content="http://192.168.68.27/x.png">');
  assert.equal(parsePreview(local, 'https://example.com/')?.imageUrl, null);
  const js = page('<meta property="og:title" content="T"><meta property="og:image" content="javascript:alert(1)">');
  assert.equal(parsePreview(js, 'https://example.com/')?.imageUrl, null);
});

test('parsePreview: null with no title; ignores tags in comments and scripts', () => {
  assert.equal(parsePreview(page('<meta property="og:description" content="No title here">'), 'https://example.com/'), null);
  assert.equal(parsePreview(page('<title>   </title>'), 'https://example.com/'), null);
  assert.equal(parsePreview('', 'https://example.com/'), null);
  const hidden = page('<!-- <meta property="og:title" content="Commented"> --><script>var s = \'<meta property="og:title" content="Script">\';</script>');
  assert.equal(parsePreview(hidden, 'https://example.com/'), null);
});

test('parsePreview: trims the title to 200 characters and the description to 300', () => {
  const html = page(`<meta property="og:title" content="${'a'.repeat(250)}"><meta property="og:description" content="${'word '.repeat(100)}">`);
  const preview = parsePreview(html, 'https://example.com/');
  assert.ok(preview.title.length <= 200);
  assert.ok(preview.title.endsWith('…'));
  assert.ok(preview.description.length <= 300);
  assert.ok(preview.description.endsWith('…'));
});

test('parsePreview: hostile 512 KB bodies parse in linear time', () => {
  const size = 512 * 1024;
  const fill = (unit) => unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
  const bodies = {
    'unclosed <meta': fill('<meta '),
    'unclosed <script': fill('<script '),
    'unclosed <style': fill('<style '),
    'unclosed <template': fill('<template '),
    'unclosed <title': fill('<title '),
    'unclosed comments': fill('<!-- '),
    'unclosed single quotes': fill("<meta a='"),
    'unclosed double quotes': fill('<meta a="'),
    'unclosed meta, then a title': `${fill('<meta content="x" ').slice(0, size - 30)}<title>T</title>`,
    'one long attribute': `<meta property="og:title" content="${'a'.repeat(size)}">`,
    'many attributes': `<meta ${fill('a=b ')}>`,
    'entities with no ending': `<title>${fill('&aaaa')}</title>`,
    'tags in the title': `<title>${fill('<a ')}</title>`,
    'closed scripts': fill('<script></script>'),
    'closed metas, an = at the end': `${fill('<meta >')}="`,
    'an open title, almost closed': `<title>${fill('x </titl')}`,
    'just <': fill('<'),
    'just <!': fill('<!'),
    'equals and spaces': `<meta ${fill('=  ')}`,
    'svg titles': fill('<svg><title>x</title>'),
    'meta in the body': `<body>${fill('<meta name=x content=y>')}`
  };
  const timings = [];
  for (const [name, html] of Object.entries(bodies)) {
    const started = performance.now();
    parsePreview(html, 'https://example.com/');
    const ms = performance.now() - started;
    timings.push(`${name}: ${ms.toFixed(1)} ms`);
    assert.ok(ms < 200, `${name} took ${ms.toFixed(0)} ms`);
  }
  console.log(`hostile bodies (512 KB each):\n  ${timings.join('\n  ')}`);
});

test('parsePreview: a > inside a quoted value, attributes without quotes, capitals, whole tag names', () => {
  const html = page('<meta property="og:title" content="a > b"><meta property=og:description content=Plain>');
  assert.deepEqual(parsePreview(html, 'https://example.com/'), { title: 'a > b', description: 'Plain', siteName: 'example.com', imageUrl: null });
  // Tags inside a closed script or style are skipped, and the page goes on after them.
  const after = page('<script>"<meta property=\'og:title\' content=\'No\'>"</script><style>a>b{}</style><meta property="og:title" content="Yes">');
  assert.equal(parsePreview(after, 'https://example.com/')?.title, 'Yes');
  // <TITLE> and <META> in capitals.
  assert.equal(parsePreview('<HEAD><TITLE>Caps</TITLE><META NAME="description" CONTENT="D"></HEAD>', 'https://example.com/')?.description, 'D');
  // <metadata> and <titles> aren't <meta> and <title>.
  assert.equal(parsePreview('<head><metadata property="og:title" content="No"><titles>No</titles></head>', 'https://example.com/'), null);
});

test('parsePreview: tags after <body> count too (Next.js streams its metadata there)', () => {
  // A static layout title in the head, the page's own tags streamed into the body.
  const streamed = page(
    '<title>Layout</title>',
    '<header><nav>Menu</nav></header><div>…</div><meta property="og:title" content="The real title"><meta property="og:image" content="/real.jpg"><meta name="description" content="Streamed">'
  );
  assert.deepEqual(parsePreview(streamed, 'https://example.com/post'), {
    title: 'The real title',
    description: 'Streamed',
    siteName: 'example.com',
    imageUrl: 'https://example.com/real.jpg'
  });
  // The head's own tags still win over the body's.
  const both = page('<meta property="og:title" content="Head">', '<meta property="og:title" content="Body">');
  assert.equal(parsePreview(both, 'https://example.com/')?.title, 'Head');
  // A body <title> only when the head had none, and never one inside an <svg>.
  const bodyTitle = page('', '<svg><title>Icon</title><path/></svg><title>Streamed title</title>');
  assert.equal(parsePreview(bodyTitle, 'https://example.com/')?.title, 'Streamed title');
  const svgOnly = page('', '<svg viewBox="0 0 1 1"><g><title>Icon</title></g></svg>');
  assert.equal(parsePreview(svgOnly, 'https://example.com/'), null);
  const headFirst = page('<title>Head title</title>', '<title>Body title</title>');
  assert.equal(parsePreview(headFirst, 'https://example.com/')?.title, 'Head title');
  // </header> isn't </head>.
  const header = '<html><head></header><meta property="og:title" content="After header"></head></html>';
  assert.equal(parsePreview(header, 'https://example.com/')?.title, 'After header');
});

// ---------- getPreview ----------

function memoryStore(rows = []) {
  const map = new Map(rows.map((r) => [r.url, r]));
  let n = 0;
  return {
    map,
    async find(url) {
      return map.get(url) || null;
    },
    async save(url, data) {
      const row = { id: map.get(url)?.id || `lp${++n}`, url, ...data };
      map.set(url, row);
      return row;
    },
    async remove(url) {
      map.delete(url);
    }
  };
}

function htmlResponse(html, headers = {}) {
  return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers } });
}

const redirect = (location, status = 302) => new Response(null, { status, headers: { Location: location } });

function stubFetch(responses) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const next = responses[calls.length - 1];
    if (!next) throw new Error(`unexpected fetch ${url}`);
    return typeof next === 'function' ? next(url, init) : next;
  };
  return { fetch, calls };
}

const OK_HTML = page('<meta property="og:title" content="A story"><meta property="og:image" content="/pic.jpg">');

test('getPreview: fetches, stores and returns a preview', async () => {
  const store = memoryStore();
  const { fetch, calls } = stubFetch([htmlResponse(OK_HTML)]);
  const now = new Date('2026-12-21T12:00:00Z');
  const row = await getPreview('https://Example.com/story?utm_source=chat#x', { fetch, store, now });
  assert.equal(row.url, 'https://example.com/story');
  assert.equal(row.kind, 'web');
  assert.equal(row.title, 'A story');
  assert.equal(row.imageUrl, 'https://example.com/pic.jpg');
  assert.equal(row.siteName, 'example.com');
  assert.equal(row.fetchedAt.getTime(), now.getTime());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://example.com/story');
  assert.equal(calls[0].init.redirect, 'manual');
  assert.ok(calls[0].init.signal);
  assert.match(calls[0].init.headers['User-Agent'], /ManchesterGentsLinkPreview/);
  assert.equal(store.map.size, 1);
});

test('getPreview: a stored row under 7 days old is returned without a fetch', async () => {
  const fetchedAt = new Date('2026-12-15T12:00:00Z');
  const store = memoryStore([{ id: 'lp9', url: 'https://example.com/', kind: 'web', title: 'Old', fetchedAt }]);
  const { fetch, calls } = stubFetch([]);
  const row = await getPreview('https://example.com/', { fetch, store, now: new Date('2026-12-21T12:00:00Z') });
  assert.equal(row.id, 'lp9');
  assert.equal(calls.length, 0);
});

test('getPreview: a row over 7 days old is fetched again and keeps its id', async () => {
  const store = memoryStore([{ id: 'lp9', url: 'https://example.com/', kind: 'web', title: 'Old', fetchedAt: new Date('2026-12-01T12:00:00Z') }]);
  const { fetch, calls } = stubFetch([htmlResponse(OK_HTML)]);
  const row = await getPreview('https://example.com/', { fetch, store, now: new Date('2026-12-21T12:00:00Z') });
  assert.equal(calls.length, 1);
  assert.equal(row.id, 'lp9');
  assert.equal(row.title, 'A story');
});

test('getPreview: a redirect to a private address returns null and makes no second fetch', async () => {
  const store = memoryStore();
  const { fetch, calls } = stubFetch([redirect('http://192.168.68.27/')]);
  assert.equal(await getPreview('https://example.com/go', { fetch, store }), null);
  assert.equal(calls.length, 1);
  assert.equal(store.map.size, 0);
});

test('getPreview: redirects to other local forms are refused too', async () => {
  for (const location of ['http://localhost/', 'http://[::1]/', 'http://10.0.0.1/', 'http://3232235777/', 'http://0x7f000001/', 'file:///etc/passwd', 'http://user:pw@example.org/', 'http://example.org:8080/']) {
    const { fetch, calls } = stubFetch([redirect(location)]);
    assert.equal(await getPreview('https://example.com/go', { fetch, store: memoryStore() }), null, location);
    assert.equal(calls.length, 1, location);
  }
});

test('getPreview: follows up to 3 redirects (relative ones too); a 4th returns null', async () => {
  const three = stubFetch([redirect('/one', 301), redirect('https://b.example.com/two', 307), redirect('https://c.example.com/three'), htmlResponse(OK_HTML)]);
  const row = await getPreview('https://example.com/start', { fetch: three.fetch, store: memoryStore() });
  assert.equal(row?.title, 'A story');
  assert.deepEqual(
    three.calls.map((c) => c.url),
    ['https://example.com/start', 'https://example.com/one', 'https://b.example.com/two', 'https://c.example.com/three']
  );
  // The image resolves against the page it came from, not the link.
  assert.equal(row.imageUrl, 'https://c.example.com/pic.jpg');
  // The row is still stored under the link the member posted.
  assert.equal(row.url, 'https://example.com/start');

  const four = stubFetch([redirect('/1'), redirect('/2'), redirect('/3'), redirect('/4')]);
  assert.equal(await getPreview('https://example.com/start', { fetch: four.fetch, store: memoryStore() }), null);
  assert.equal(four.calls.length, 4);
});

test('getPreview: a non-HTML response returns null and stores nothing', async () => {
  const store = memoryStore();
  const { fetch } = stubFetch([new Response('{"a":1}', { status: 200, headers: { 'Content-Type': 'application/json' } })]);
  assert.equal(await getPreview('https://example.com/api', { fetch, store }), null);
  const pdf = stubFetch([new Response('%PDF', { status: 200, headers: { 'Content-Type': 'application/pdf' } })]);
  assert.equal(await getPreview('https://example.com/a.pdf', { fetch: pdf.fetch, store }), null);
  const none = stubFetch([new Response(OK_HTML, { status: 200, headers: {} })]);
  assert.equal(await getPreview('https://example.com/x', { fetch: none.fetch, store }), null);
  assert.equal(store.map.size, 0);
});

test('getPreview: XHTML is fine; an error status, a page with no title or a thrown fetch is null', async () => {
  const xhtml = stubFetch([htmlResponse(OK_HTML, { 'Content-Type': 'application/xhtml+xml' })]);
  assert.equal((await getPreview('https://example.com/x', { fetch: xhtml.fetch, store: memoryStore() }))?.title, 'A story');
  const store = memoryStore();
  const missing = stubFetch([new Response(OK_HTML, { status: 404, headers: { 'Content-Type': 'text/html' } })]);
  assert.equal(await getPreview('https://example.com/gone', { fetch: missing.fetch, store }), null);
  const untitled = stubFetch([htmlResponse(page('<meta name="description" content="x">'))]);
  assert.equal(await getPreview('https://example.com/untitled', { fetch: untitled.fetch, store }), null);
  const thrown = stubFetch([() => Promise.reject(new TypeError('network'))]);
  assert.equal(await getPreview('https://example.com/down', { fetch: thrown.fetch, store }), null);
  assert.equal(store.map.size, 0);
});

test('getPreview: a blocked or bad link makes no fetch at all', async () => {
  for (const url of ['http://192.168.68.27/', 'http://localhost:3000/', 'http://[::1]/', 'http://10.0.0.1/', 'javascript:alert(1)', 'https://user:pw@example.com/', 'nonsense']) {
    const { fetch, calls } = stubFetch([]);
    assert.equal(await getPreview(url, { fetch, store: memoryStore() }), null, url);
    assert.equal(calls.length, 0, url);
  }
});

test('getPreview: gives up after the timeout', async () => {
  const hang = (url, init) =>
    new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason));
    });
  const { fetch } = stubFetch([hang]);
  const started = Date.now();
  assert.equal(await getPreview('https://example.com/slow', { fetch, store: memoryStore(), timeoutMs: 50 }), null);
  assert.ok(Date.now() - started < 2000);
});

test('getPreview: reads at most 512 KB, then stops reading and parses what it has', async () => {
  const head = new TextEncoder().encode(page('<meta property="og:title" content="Big page">').replace('</body></html>', ''));
  const filler = new TextEncoder().encode('<p>' + 'x'.repeat(16 * 1024) + '</p>');
  let sent = 0;
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(head);
      sent += head.byteLength;
    },
    pull(controller) {
      controller.enqueue(filler);
      sent += filler.byteLength;
      if (sent > 4 * 1024 * 1024) controller.close();
    },
    cancel() {
      cancelled = true;
    }
  });
  const { fetch } = stubFetch([new Response(body, { status: 200, headers: { 'Content-Type': 'text/html' } })]);
  const row = await getPreview('https://example.com/big', { fetch, store: memoryStore() });
  assert.equal(row?.title, 'Big page');
  assert.equal(cancelled, true);
  assert.ok(sent < 1024 * 1024, `read ${sent} bytes`);
});

test('getPreview: our own pages are built without fetching them', async () => {
  for (const host of ['manchestergents.com', 'www.manchestergents.com', 'dev.manchestergents.com', 'uat.manchestergents.com']) {
    const { fetch, calls } = stubFetch([]);
    const seen = [];
    const ownPage = async (url) => {
      seen.push(url.href);
      return { kind: 'site', title: 'Manchester Gents', description: null, siteName: 'Manchester Gents', imageUrl: null };
    };
    const row = await getPreview(`https://${host}/`, { fetch, store: memoryStore(), ownPage });
    assert.equal(row?.kind, 'site', host);
    assert.equal(calls.length, 0, host);
    assert.deepEqual(seen, [`https://${host}/`]);
  }
  const none = await getPreview('https://www.manchestergents.com/events/nope', { fetch: stubFetch([]).fetch, store: memoryStore(), ownPage: async () => null });
  assert.equal(none, null);
});

test('getPreview: our own pages are rebuilt every time, never served from the 7-day store', async () => {
  const url = 'https://www.manchestergents.com/members/u1';
  const fetchedAt = new Date('2026-12-20T12:00:00Z');
  const store = memoryStore([{ id: 'lp7', url, kind: 'member', title: 'Old name', imageUrl: 'https://cdn.example.com/old.jpg', fetchedAt }]);
  const now = new Date('2026-12-21T12:00:00Z');
  const renamed = async () => ({ kind: 'member', title: 'New name', description: null, siteName: 'Manchester Gents', imageUrl: 'https://cdn.example.com/new.jpg' });
  const row = await getPreview(url, { fetch: stubFetch([]).fetch, store, ownPage: renamed, now });
  assert.equal(row.id, 'lp7');
  assert.equal(row.title, 'New name');
  assert.equal(store.map.get(url).imageUrl, 'https://cdn.example.com/new.jpg');
  // Gone since (account deleted, night unpublished): no card, even with a fresh row stored.
  assert.equal(await getPreview(url, { fetch: stubFetch([]).fetch, store, ownPage: async () => null, now }), null);
});

test('getPreview: an own page that has gone deletes its row (old messages lose the card and picture)', async () => {
  const url = 'https://www.manchestergents.com/members/u1';
  const row = { id: 'lp7', url, kind: 'member', title: 'Deleted member', imageUrl: 'https://cdn.example.com/a.jpg', fetchedAt: new Date() };
  const store = memoryStore([row]);
  assert.equal(await getPreview(url, { fetch: stubFetch([]).fetch, store, ownPage: async () => null }), null);
  assert.equal(store.map.has(url), false);
  // A lookup that fails (the database blinked) isn't "gone": the row stays.
  const kept = memoryStore([row]);
  const failing = async () => {
    throw Object.assign(new Error('timeout'), { code: 'P1008' });
  };
  assert.equal(await getPreview(url, { fetch: stubFetch([]).fetch, store: kept, ownPage: failing }), null);
  assert.equal(kept.map.has(url), true);
  // Another site's failed fetch never deletes anything either.
  const web = memoryStore([{ id: 'lp8', url: 'https://example.com/', kind: 'web', title: 'Old', fetchedAt: new Date('2026-01-01T00:00:00Z') }]);
  const down = stubFetch([new Response('nope', { status: 500, headers: { 'Content-Type': 'text/html' } })]);
  assert.equal(await getPreview('https://example.com/', { fetch: down.fetch, store: web }), null);
  assert.equal(web.map.has('https://example.com/'), true);
});

// ---------- ownPagePreview ----------

function ownDeps({ event = null, member = null, cover = null } = {}) {
  const asked = [];
  return {
    asked,
    deps: {
      now: new Date('2026-12-21T12:00:00Z'),
      findEvent: async (slug) => {
        asked.push(['event', slug]);
        return event && event.slug === slug ? event : null;
      },
      findMember: async (id) => {
        asked.push(['member', id]);
        return member && member.id === id ? member : null;
      },
      coverFor: async () => cover
    }
  };
}

const JANUARY = {
  id: 'ev1',
  slug: 'january-social',
  title: 'January Social',
  startTime: new Date('2027-01-14T19:00:00Z'),
  location: 'The Lodge, Spinningfields',
  published: true
};

test('isOwnHost: the club’s four hosts only', () => {
  for (const host of ['manchestergents.com', 'www.manchestergents.com', 'dev.manchestergents.com', 'uat.manchestergents.com']) assert.equal(isOwnHost(host), true, host);
  for (const host of ['chat.manchestergents.com', 'evilmanchestergents.com', 'manchestergents.com.evil.com', 'example.com']) assert.equal(isOwnHost(host), false, host);
});

test('ownPagePreview: a night has its name, date and cover', async () => {
  const { deps } = ownDeps({ event: JANUARY, cover: { url: '/images/covers/jan.jpg' } });
  const preview = await ownPagePreview(new URL('https://www.manchestergents.com/events/january-social'), deps);
  assert.deepEqual(preview, {
    kind: 'night',
    title: 'January Social',
    description: 'Thursday 14 January 2027, from 7pm',
    siteName: 'Manchester Gents',
    imageUrl: 'https://www.manchestergents.com/images/covers/jan.jpg'
  });
  const photos = await ownPagePreview(new URL('https://dev.manchestergents.com/events/january-social/photos'), deps);
  assert.equal(photos?.kind, 'night');
  assert.equal(photos.description, 'Photos · Thursday 14 January 2027, from 7pm');
});

test('ownPagePreview: a night with no cover has no picture; a missing or unpublished night has no card', async () => {
  const bare = ownDeps({ event: JANUARY });
  assert.equal((await ownPagePreview(new URL('https://manchestergents.com/events/january-social'), bare.deps))?.imageUrl, null);
  const missing = ownDeps({ event: JANUARY });
  assert.equal(await ownPagePreview(new URL('https://manchestergents.com/events/no-such-night'), missing.deps), null);
  const hidden = ownDeps({ event: { ...JANUARY, published: false }, cover: { url: 'https://cdn.example.com/x.jpg' } });
  assert.equal(await ownPagePreview(new URL('https://manchestergents.com/events/january-social'), hidden.deps), null);
});

test('ownPagePreview: a test night gets the club’s card, as its share card does', async () => {
  const { deps } = ownDeps({ event: { ...JANUARY, isTest: true }, cover: { url: 'https://cdn.example.com/x.jpg' } });
  const preview = await ownPagePreview(new URL('https://www.manchestergents.com/events/january-social'), deps);
  assert.equal(preview?.kind, 'site');
  assert.equal(preview.title, 'Manchester Gents');
  assert.equal(preview.imageUrl, 'https://www.manchestergents.com/opengraph-image');
});

test('ownPagePreview: a member has their name and photo', async () => {
  const { deps } = ownDeps({ member: { id: 'u1', name: 'Alfie S', avatarUrl: 'https://cdn.example.com/a.jpg' } });
  assert.deepEqual(await ownPagePreview(new URL('https://www.manchestergents.com/members/u1'), deps), {
    kind: 'member',
    title: 'Alfie S',
    description: null,
    siteName: 'Manchester Gents',
    imageUrl: 'https://cdn.example.com/a.jpg'
  });
  assert.equal(await ownPagePreview(new URL('https://www.manchestergents.com/members/nobody'), deps), null);
});

test('ownPagePreview: the home page, the gallery and anything else are the club’s card', async () => {
  for (const path of ['/', '/gallery', '/gallery/2026', '/events', '/events/latest', '/chat']) {
    const { deps, asked } = ownDeps();
    const preview = await ownPagePreview(new URL(`https://www.manchestergents.com${path}`), deps);
    assert.equal(preview?.kind, 'site', path);
    assert.equal(preview.title, 'Manchester Gents');
    assert.match(preview.description, /suited social in Manchester/);
    assert.equal(preview.imageUrl, 'https://www.manchestergents.com/opengraph-image');
    assert.deepEqual(asked, [], path);
  }
});

// ---------- fetchPreviewImage ----------

const imageResponse = (bytes, type = 'image/jpeg', headers = {}) => new Response(bytes, { status: 200, headers: { 'Content-Type': type, ...headers } });

test('fetchPreviewImage: returns the bytes and type of an image', async () => {
  const { fetch, calls } = stubFetch([redirect('https://cdn.example.com/b.jpg'), imageResponse(new Uint8Array([1, 2, 3]), 'image/jpeg; charset=binary')]);
  const image = await fetchPreviewImage('https://example.com/a.jpg', { fetch });
  assert.equal(image.contentType, 'image/jpeg');
  assert.deepEqual([...image.bytes], [1, 2, 3]);
  assert.equal(calls[0].init.redirect, 'manual');
});

test('fetchPreviewImage: no SVG, no HTML, nothing local, nothing over the limit', async () => {
  assert.equal(await fetchPreviewImage('https://example.com/a.svg', stubFetch([imageResponse('<svg/>', 'image/svg+xml')])), null);
  assert.equal(await fetchPreviewImage('https://example.com/a', stubFetch([imageResponse('<html>', 'text/html')])), null);
  assert.equal(await fetchPreviewImage('https://example.com/a', stubFetch([imageResponse('x', '')])), null);
  const local = stubFetch([redirect('http://169.254.169.254/latest/meta-data')]);
  assert.equal(await fetchPreviewImage('https://example.com/a.jpg', local), null);
  assert.equal(local.calls.length, 1);
  const direct = stubFetch([]);
  assert.equal(await fetchPreviewImage('http://127.0.0.1/a.jpg', direct), null);
  assert.equal(direct.calls.length, 0);
  // Says it's too big.
  assert.equal(await fetchPreviewImage('https://example.com/a.jpg', stubFetch([imageResponse(new Uint8Array(10), 'image/png', { 'Content-Length': String(6 * 1024 * 1024) })])), null);
  // Doesn't say, and is: stops reading.
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(1024));
    },
    cancel() {
      cancelled = true;
    }
  });
  assert.equal(await fetchPreviewImage('https://example.com/a.jpg', { ...stubFetch([imageResponse(body, 'image/png')]), maxBytes: 8 * 1024 }), null);
  assert.equal(cancelled, true);
  // A 4th redirect.
  assert.equal(await fetchPreviewImage('https://example.com/a.jpg', stubFetch([redirect('/1'), redirect('/2'), redirect('/3'), redirect('/4')])), null);
});

// ---------- the internal route's helpers ----------

test('previewForClient: what the chat server gets', () => {
  const row = { id: 'lp1', url: 'https://example.com/', kind: 'web', title: 'T', description: null, siteName: 'example.com', imageUrl: 'https://example.com/i.jpg', fetchedAt: new Date() };
  const shaped = previewForClient(row);
  assert.match(shaped.imageVersion, /^[0-9a-f]{12}$/);
  assert.deepEqual(shaped, { id: 'lp1', url: 'https://example.com/', kind: 'web', title: 'T', description: null, siteName: 'example.com', hasImage: true, imageVersion: shaped.imageVersion });
  // Stable for the same picture, different for a new one.
  assert.equal(previewForClient({ ...row }).imageVersion, shaped.imageVersion);
  assert.notEqual(previewForClient({ ...row, imageUrl: 'https://example.com/new.jpg' }).imageVersion, shaped.imageVersion);
  const bare = previewForClient({ ...row, imageUrl: null });
  assert.equal(bare.hasImage, false);
  assert.equal(bare.imageVersion, null);
  assert.equal(previewForClient(null), null);
});

test('secretMatches: the Bearer secret, exactly', () => {
  assert.equal(secretMatches('Bearer s3cret-value', 's3cret-value'), true);
  assert.equal(secretMatches('Bearer s3cret-valuf', 's3cret-value'), false);
  assert.equal(secretMatches('Bearer s3cret', 's3cret-value'), false);
  assert.equal(secretMatches('s3cret-value', 's3cret-value'), false);
  assert.equal(secretMatches('Bearer ', 's3cret-value'), false);
  assert.equal(secretMatches('', 's3cret-value'), false);
  assert.equal(secretMatches(null, 's3cret-value'), false);
  // No secret set means nobody gets in.
  assert.equal(secretMatches('Bearer ', ''), false);
  assert.equal(secretMatches('Bearer undefined', undefined), false);
});

// ---------- forgetting a deleted member ----------

test('isMemberPreviewUrl: the member’s page on any of our hosts, in the forms getPreview keys', () => {
  for (const url of [
    'https://www.manchestergents.com/members/u1',
    'https://manchestergents.com/members/u1/',
    'http://dev.manchestergents.com/members/u1',
    'https://uat.manchestergents.com/members/u1?from=chat',
    'https://www.manchestergents.com:443/members/u1'
  ]) {
    assert.equal(isMemberPreviewUrl(url, 'u1'), true, url);
  }
  for (const url of [
    'https://www.manchestergents.com/members/u10',
    'https://www.manchestergents.com/members/u1/photos',
    'https://www.manchestergents.com/events/u1',
    'https://example.com/members/u1',
    'https://chat.manchestergents.com/members/u1',
    'not a url'
  ]) {
    assert.equal(isMemberPreviewUrl(url, 'u1'), false, url);
  }
  assert.equal(isMemberPreviewUrl('https://www.manchestergents.com/members/u1', ''), false);
});

test('forgetMemberPreviews: deletes only that member’s cards', async () => {
  const rows = [
    { id: 'a', url: 'https://www.manchestergents.com/members/u1', kind: 'member' },
    { id: 'b', url: 'https://dev.manchestergents.com/members/u1/', kind: 'member' },
    { id: 'c', url: 'https://www.manchestergents.com/members/u1?x=1', kind: 'member' },
    { id: 'd', url: 'https://www.manchestergents.com/members/u10', kind: 'member' },
    { id: 'e', url: 'https://example.com/members/u1', kind: 'web' },
    { id: 'f', url: 'https://www.manchestergents.com/events/january-social', kind: 'night' }
  ];
  const asked = [];
  let removed = [];
  const store = {
    async memberCandidates(fragment) {
      asked.push(fragment);
      return rows.filter((r) => r.url.includes(fragment));
    },
    async removeIds(ids) {
      removed = ids;
    }
  };
  assert.equal(await forgetMemberPreviews('u1', { store }), 3);
  assert.deepEqual(removed.sort(), ['a', 'b', 'c']);
  assert.deepEqual(asked, ['/members/u1']);
  removed = [];
  assert.equal(await forgetMemberPreviews('nobody', { store }), 0);
  assert.deepEqual(removed, []);
  assert.equal(await forgetMemberPreviews('', { store }), 0);
});
