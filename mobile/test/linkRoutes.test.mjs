import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardLabel, findNightId, imageSource, linkTarget, siteLabel } from '../src/lib/linkRoutes.js';

const API = 'https://www.manchestergents.com';
const night = (url) => linkTarget({ url, kind: 'night' }, { apiUrl: API });
const member = (url) => linkTarget({ url, kind: 'member' }, { apiUrl: API });
const site = (url) => linkTarget({ url, kind: 'site' }, { apiUrl: API });
const web = (url) => linkTarget({ url, kind: 'web' }, { apiUrl: API });

test('our night links open the night by slug; photos open its gallery', () => {
  assert.deepEqual(night('https://www.manchestergents.com/events/whisky-night'), { type: 'night', slug: 'whisky-night' });
  assert.deepEqual(night('https://manchestergents.com/events/whisky-night/'), { type: 'night', slug: 'whisky-night' });
  assert.deepEqual(night('https://www.manchestergents.com/events/caf%C3%A9-night?utm_source=x'), { type: 'night', slug: 'café-night' });
  assert.deepEqual(site('https://www.manchestergents.com/events/whisky-night/photos'), { type: 'gallery', slug: 'whisky-night' });
  assert.deepEqual(night('https://www.manchestergents.com/events/whisky-night/photos'), { type: 'gallery', slug: 'whisky-night' });
});

test('our member links open the member screen', () => {
  assert.deepEqual(member('https://www.manchestergents.com/members/abc123'), { type: 'member', id: 'abc123' });
  assert.deepEqual(member('https://manchestergents.com/members/abc123/'), { type: 'member', id: 'abc123' });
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
