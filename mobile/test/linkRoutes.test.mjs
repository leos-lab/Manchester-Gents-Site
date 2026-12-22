import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardLabel, findNightId, imageSource, isOwnLink, linkTarget, siteLabel } from '../src/lib/linkRoutes.js';

const API = 'https://www.manchestergents.com';
// Every target carries the link as it was parsed (url); the in-app ones are
// compared without it here.
const inApp = (target) => {
  if (!target || target.type === 'external') return target;
  const { url, ...rest } = target;
  return rest;
};
const night = (url) => inApp(linkTarget({ url, kind: 'night' }, { apiUrl: API }));
const member = (url) => inApp(linkTarget({ url, kind: 'member' }, { apiUrl: API }));
const site = (url) => inApp(linkTarget({ url, kind: 'site' }, { apiUrl: API }));
const MEMBER_ID = 'cmj4x2k9p0000ab12cd34ef56';
const web = (url) => linkTarget({ url, kind: 'web' }, { apiUrl: API });

test('our night links open the night by slug; photos open its gallery', () => {
  assert.deepEqual(night('https://www.manchestergents.com/events/whisky-night'), { type: 'night', slug: 'whisky-night' });
  assert.deepEqual(night('https://manchestergents.com/events/whisky-night/'), { type: 'night', slug: 'whisky-night' });
  assert.deepEqual(night('https://www.manchestergents.com/events/Whisky-Night-2?utm_source=x'), { type: 'night', slug: 'Whisky-Night-2' });
  assert.deepEqual(site('https://www.manchestergents.com/events/whisky-night/photos'), { type: 'gallery', slug: 'whisky-night' });
  assert.deepEqual(night('https://www.manchestergents.com/events/whisky-night/photos'), { type: 'gallery', slug: 'whisky-night' });
});

test('our member links open the member screen', () => {
  assert.deepEqual(member(`https://www.manchestergents.com/members/${MEMBER_ID}`), { type: 'member', id: MEMBER_ID });
  assert.deepEqual(member(`https://manchestergents.com/members/${MEMBER_ID}/`), { type: 'member', id: MEMBER_ID });
});

test('a slug or member id outside the safe characters goes to the browser, never into a route', () => {
  for (const path of ['/events/..%2Fadmin', '/events/a%2Fb', '/events/caf%C3%A9-night', '/events/x%3Fy%3D1', '/events/%20', '/events/a.b']) {
    const target = linkTarget({ url: `https://www.manchestergents.com${path}`, kind: 'night' }, { apiUrl: API });
    assert.equal(target.type, 'external', path);
  }
  assert.equal(linkTarget({ url: 'https://www.manchestergents.com/events/..%2F..%2Fx/photos', kind: 'site' }, { apiUrl: API }).type, 'external');
  for (const id of ['abc123', '..%2Fsettings', `${MEMBER_ID}%2F..`, `${MEMBER_ID}x`, MEMBER_ID.toUpperCase()]) {
    assert.equal(linkTarget({ url: `https://www.manchestergents.com/members/${id}`, kind: 'member' }, { apiUrl: API }).type, 'external', id);
  }
});

test('every target carries the normalised link, which is what the browser opens', () => {
  assert.equal(
    linkTarget({ url: 'https://www.manchestergents.com/events/whisky-night', kind: 'night' }, { apiUrl: API }).url,
    'https://www.manchestergents.com/events/whisky-night'
  );
  assert.equal(linkTarget({ url: 'HTTPS://Example.COM/a b', kind: 'web' }, { apiUrl: API }).url, 'https://example.com/a%20b');
  assert.equal(linkTarget({ url: 'https://www.manchestergents.com', kind: 'site' }, { apiUrl: API }).url, 'https://www.manchestergents.com/');
});

test('other pages of ours: home, the nights list, the members list; the rest go to the browser', () => {
  assert.deepEqual(site('https://www.manchestergents.com/'), { type: 'screen', path: '/home' });
  assert.deepEqual(site('https://www.manchestergents.com'), { type: 'screen', path: '/home' });
  assert.deepEqual(site('https://www.manchestergents.com/events'), { type: 'screen', path: '/events' });
  assert.deepEqual(site('https://www.manchestergents.com/members'), { type: 'screen', path: '/members' });
  assert.deepEqual(site('https://www.manchestergents.com/privacy'), { type: 'external', url: 'https://www.manchestergents.com/privacy' });
  assert.deepEqual(site('https://www.manchestergents.com/events/latest'), { type: 'external', url: 'https://www.manchestergents.com/events/latest' });
});

test('a kind that disagrees with the path goes to the browser', () => {
  assert.equal(member('https://www.manchestergents.com/events/x').type, 'external');
  assert.equal(night('https://www.manchestergents.com/members/x').type, 'external');
});

test('other sites, and look-alike hosts, go to the browser', () => {
  assert.deepEqual(web('https://example.com/events/x'), { type: 'external', url: 'https://example.com/events/x' });
  assert.equal(night('https://manchestergents.com.evil.test/events/x').type, 'external');
  assert.equal(night('https://evilmanchestergents.com/events/x').type, 'external');
  assert.equal(night('https://dev.manchestergents.com/events/x').type, 'external'); // not this build's host
});

test('a dev build matches its own host, with or without www.', () => {
  const dev = { apiUrl: 'https://dev.manchestergents.com' };
  assert.equal(linkTarget({ url: 'https://dev.manchestergents.com/events/x', kind: 'night' }, dev).type, 'night');
  assert.equal(linkTarget({ url: 'https://www.dev.manchestergents.com/events/x', kind: 'night' }, dev).type, 'night');
});

test('only http and https ever open', () => {
  assert.equal(linkTarget({ url: 'javascript:alert(1)', kind: 'web' }, { apiUrl: API }), null);
  assert.equal(linkTarget({ url: 'file:///etc/passwd', kind: 'web' }, { apiUrl: API }), null);
  assert.equal(linkTarget({ url: 'mailto:a@b.c', kind: 'web' }, { apiUrl: API }), null);
  assert.equal(linkTarget({ url: 'not a url', kind: 'web' }, { apiUrl: API }), null);
  assert.equal(linkTarget(null, { apiUrl: API }), null);
});

test('imageSource: only our preview picture route, against the API host', () => {
  assert.deepEqual(imageSource('/api/v1/link-preview/abc/image?v=0123456789ab', API), { uri: `${API}/api/v1/link-preview/abc/image?v=0123456789ab` });
  assert.equal(imageSource(null, API), null);
  assert.equal(imageSource('https://evil.test/x.png', API), null);
  assert.equal(imageSource('//evil.test/api/v1/link-preview/x', API), null);
  assert.equal(imageSource('/api/v1/other', API), null);
  assert.equal(imageSource('/api/v1/link-preview/../me', API), null);
  // Exactly the website's route (lib/chatLinks.js PREVIEW_IMAGE), nothing more.
  assert.equal(imageSource('/api/v1/link-preview/abc', API), null);
  assert.equal(imageSource('/api/v1/link-preview/abc/image', API), null);
  assert.equal(imageSource('/api/v1/link-preview/abc/image?v=0123456789AB', API), null);
  assert.equal(imageSource('/api/v1/link-preview/abc/image?v=0123456789ab&x=1', API), null);
  assert.equal(imageSource('/api/v1/link-preview/a%2Fb/image?v=0123456789ab', API), null);
  assert.equal(imageSource('/api/v1/link-preview/abc/other?v=0123456789ab', API), null);
});

test('label: "Link: <title>, <site>", the host when there is no site name', () => {
  assert.equal(
    cardLabel({ title: 'Whisky night', siteName: 'Manchester Gents', url: 'https://www.manchestergents.com/events/x' }),
    'Link: Whisky night, Manchester Gents'
  );
  assert.equal(cardLabel({ title: 'A post', siteName: null, url: 'https://blog.example.com/p/1' }), 'Link: A post, blog.example.com');
  assert.equal(siteLabel({ siteName: '  ', url: 'https://www.example.com/x' }), 'example.com');
});

test('findNightId looks in upcoming then past nights for the slug', async () => {
  const calls = [];
  const api = {
    events: async (scope) => {
      calls.push(scope);
      return { events: scope === 'upcoming' ? [{ id: 'e1', slug: 'a' }] : [{ id: 'e2', slug: 'b' }] };
    }
  };
  assert.equal(await findNightId('a', api), 'e1');
  assert.deepEqual(calls, ['upcoming']);
  assert.equal(await findNightId('b', api), 'e2');
  assert.equal(await findNightId('zzz', api), null);
  assert.equal(
    await findNightId('a', {
      events: async () => {
        throw new Error('offline');
      }
    }),
    null
  );
});

test('findNightId asks the night route with the slug first, falling back to the lists when it fails', async () => {
  const asked = [];
  const fresh = {
    event: async (key) => (asked.push(key), { event: { id: 'e9', slug: key } }),
    events: async () => assert.fail('lists not needed')
  };
  assert.equal(await findNightId('whisky', fresh), 'e9');
  assert.deepEqual(asked, ['whisky']);
  const older = {
    event: async () => {
      throw Object.assign(new Error('Event not found.'), { status: 404 });
    },
    events: async (scope) => ({ events: scope === 'past' ? [{ id: 'e2', slug: 'b' }] : [] })
  };
  assert.equal(await findNightId('b', older), 'e2');
  assert.equal(await findNightId('nope', older), null);
});

test('our own pages are known, with or without www, and nobody else’s', () => {
  assert.equal(isOwnLink('https://manchestergents.com/privacy', API), true);
  assert.equal(isOwnLink('https://www.manchestergents.com/events/latest', API), true);
  for (const url of ['https://manchestergents.com.evil.com/', 'https://evilmanchestergents.com/', 'https://example.com', 'javascript:alert(1)', null]) {
    assert.equal(isOwnLink(url, API), false, String(url));
  }
});
