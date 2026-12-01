// The app's src/lib/cover.js must pick the same cover for a night as the
// website's lib/covers.js, so a night looks the same on both.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverFor, coversFor, withCovers, parseCoverFocus, normaliseLocation, clubCoverFrom, clubCoverFromHero } from '../src/lib/cover.js';
import * as site from '../../lib/covers.js';

const december = {
  id: 'dec',
  slug: 'december-social',
  title: 'December Social',
  location: 'The Lodge, Spinningfields',
  startTime: '2026-12-10T19:00:00.000Z',
  coverImageUrl: 'https://photos.example/dec.jpg',
  coverFocus: { x: 40, y: 30, mobile: { x: 55, y: 20 } }
};
const october = { ...december, id: 'oct', slug: 'october-social', title: 'October Social', startTime: '2026-10-15T18:00:00.000Z', coverImageUrl: 'https://photos.example/oct.jpg', coverFocus: null };
const elsewhere = { ...december, id: 'cloud', slug: 'cloud', title: 'Cloud 23 drinks', location: 'Cloud 23, Beetham Tower', coverImageUrl: 'https://photos.example/cloud.jpg' };
const january = {
  id: 'jan',
  slug: 'january-social',
  title: 'January Social',
  location: 'the lodge,  Spinningfields.',
  startTime: '2027-01-14T19:00:00.000Z',
  coverImageUrl: null,
  coverFocus: null,
  featuredPhotoIds: ['p2', 'p1']
};
const noVenue = { ...january, id: 'pop', location: null, featuredPhotoIds: [] };
const stringFocus = { ...october, id: 'str', coverFocus: '{"x":10,"y":90}' };
const photos = [
  { id: 'p1', src: 'https://photos.example/p1.jpg' },
  { id: 'p2', src: 'https://photos.example/p2.jpg', srcSet: 'p2 1x' }
];

// Enough of prisma.event.findMany for lib/covers.js (dates as Date objects, as Prisma gives them).
function fakePrisma(rows) {
  const asDb = rows.map((r) => ({ ...r, startTime: new Date(r.startTime) }));
  return {
    event: {
      async findMany({ where }) {
        return asDb.filter((r) => {
          if (where.id?.not && r.id === where.id.not) return false;
          if (where.startTime?.lt && !(r.startTime < where.startTime.lt)) return false;
          if (where.location?.startsWith && !String(r.location || '').toLowerCase().startsWith(where.location.startsWith.toLowerCase())) return false;
          if (where.location?.not === null && !r.location) return false;
          return Boolean(r.coverImageUrl);
        });
      }
    }
  };
}

// Dates in the site's result come back as Date objects; compare as ISO strings.
const plain = (cover) =>
  cover && { ...cover, from: cover.from ? { ...cover.from, startTime: new Date(cover.from.startTime).toISOString() } : null, srcSet: cover.srcSet ?? undefined };

const nights = [december, october, elsewhere, january, noVenue, stringFocus];

test('the same cover as the website for every night', async () => {
  const prisma = fakePrisma(nights);
  const siteCovers = await site.coversForEvents(nights, { prisma });
  const appCovers = coversFor(nights);
  for (const night of nights) {
    assert.deepEqual(plain(appCovers.get(night.id)), plain(siteCovers.get(night.id)), `${night.id} differs`);
    assert.deepEqual(plain(coverFor(night, { candidates: nights })), plain(await site.coverForEvent(night, { prisma })), `${night.id} differs (one at a time)`);
  }
});

test('featured photos, when both have the gallery', async () => {
  const prisma = fakePrisma(nights);
  const siteCover = await site.coverForEvent(january, { prisma, photos });
  const appCover = coverFor(january, { candidates: nights, photos });
  assert.deepEqual(plain(appCover), plain(siteCover));
  assert.equal(appCover.url, 'https://photos.example/p2.jpg');
});

test('the venue fallback names the night it came from', () => {
  const cover = coverFor(january, { candidates: nights });
  assert.equal(cover.source, 'venue');
  assert.equal(cover.url, december.coverImageUrl);
  assert.equal(cover.credit, 'Cover: December Social at The Lodge');
  assert.deepEqual(cover.mobileFocus, { x: 55, y: 20 });
});

test('a cover from the API is kept', () => {
  const api = { url: 'https://photos.example/api.jpg', focus: { x: 1, y: 2 }, mobileFocus: null };
  const [kept, filled] = withCovers([{ ...january, cover: api }, january], { candidates: nights });
  assert.equal(kept.cover, api);
  assert.equal(filled.cover.source, 'venue');
});

test('helpers match the website', () => {
  for (const value of [null, '{"x":10,"y":90}', { x: 120, y: -3, mobile: { x: 5, y: 5 } }, 'nonsense']) {
    assert.deepEqual(parseCoverFocus(value), site.parseCoverFocus(value));
  }
  for (const value of ['The Lodge,  Spinningfields.', 'Albert’s Schloss', null]) {
    assert.equal(normaliseLocation(value), site.normaliseLocation(value));
  }
});

test('the club cover for nights to come with nothing else (when the site has that step)', async (t) => {
  if (!site.clubCoverFrom) return t.skip('lib/covers.js has no club cover step');
  const home = { heroPhoto: { src: 'https://photos.example/club.jpg', srcSet: null, focus: { x: 30, y: 60 } }, heroCaption: 'Cover: Summer at The Lodge' };
  assert.deepEqual(clubCoverFrom(home), site.clubCoverFrom(home));
  assert.deepEqual(clubCoverFrom({ heroPhoto: { src: 'x.jpg' } }), site.clubCoverFrom({ heroPhoto: { src: 'x.jpg' } }));
  const club = clubCoverFromHero({ src: home.heroPhoto.src, focus: home.heroPhoto.focus, caption: home.heroCaption });
  assert.equal(club.credit, 'Cover: Summer at The Lodge');
  const now = new Date('2026-12-01T10:00:00Z');
  // A night still to come with no venue match gets it; a past one doesn't.
  assert.equal(coverFor(noVenue, { candidates: nights, club, now }).source, 'club');
  assert.equal(coverFor({ ...noVenue, startTime: '2026-11-01T19:00:00Z' }, { candidates: nights, club, now }), null);
});
