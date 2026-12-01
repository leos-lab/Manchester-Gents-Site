// Unit tests for lib/covers.js (npm run test:unit), with a stand-in database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverForEvent, coversForEvents, parseCoverFocus, normaliseLocation } from '../lib/covers.js';

const december = {
  id: 'dec',
  slug: 'december-social',
  title: 'December Social',
  location: 'The Lodge, Spinningfields',
  startTime: new Date('2026-12-10T19:00:00Z'),
  coverImageUrl: 'https://photos.example/dec.jpg',
  coverFocus: { x: 40, y: 30, mobile: { x: 55, y: 20 } }
};
const october = { ...december, id: 'oct', title: 'October Social', startTime: new Date('2026-10-15T18:00:00Z'), coverImageUrl: 'https://photos.example/oct.jpg', coverFocus: null };
const elsewhere = { ...december, id: 'cloud', title: 'Cloud 23 drinks', location: 'Cloud 23, Beetham Tower', coverImageUrl: 'https://photos.example/cloud.jpg' };
const january = {
  id: 'jan',
  slug: 'january-social',
  title: 'January Social',
  location: 'the lodge,  Spinningfields.',
  startTime: new Date('2027-01-14T19:00:00Z'),
  coverImageUrl: null,
  coverFocus: null,
  featuredPhotoIds: []
};

// "Now" for the venue tests: October has happened; November, December and January are still to come.
const now = new Date('2026-11-01T12:00:00Z');

// Enough of prisma.event.findMany for these lookups.
function fakePrisma(rows) {
  const calls = [];
  return {
    calls,
    event: {
      async findMany({ where }) {
        calls.push(where);
        return rows.filter((r) => {
          if (where.isTest === false && r.isTest) return false;
          if (where.id?.not && r.id === where.id.not) return false;
          if (where.startTime?.lt && !(r.startTime < where.startTime.lt)) return false;
          if (where.location?.startsWith && !r.location.toLowerCase().startsWith(where.location.startsWith.toLowerCase())) return false;
          return Boolean(r.coverImageUrl);
        });
      }
    }
  };
}

test('focus points: wide and tall', () => {
  assert.deepEqual(parseCoverFocus({ x: 40, y: 30, mobile: { x: 55, y: 20 } }), { focus: { x: 40, y: 30 }, mobileFocus: { x: 55, y: 20 } });
  assert.deepEqual(parseCoverFocus(null), { focus: { x: 50, y: 50 }, mobileFocus: null });
  assert.deepEqual(parseCoverFocus('{"x":10,"y":120}'), { focus: { x: 10, y: 100 }, mobileFocus: null });
  assert.deepEqual(parseCoverFocus({ x: 'a' }), { focus: { x: 50, y: 50 }, mobileFocus: null });
});

test('locations compare loosely', () => {
  assert.equal(normaliseLocation('the lodge,  Spinningfields.'), normaliseLocation('The Lodge, Spinningfields'));
  assert.equal(normaliseLocation('Albert’s Schloss'), "albert's schloss");
  assert.equal(normaliseLocation(null), '');
});

test('own cover first, no database query', async () => {
  const prisma = fakePrisma([]);
  const cover = await coverForEvent(december, { prisma });
  assert.equal(cover.source, 'own');
  assert.equal(cover.url, 'https://photos.example/dec.jpg');
  assert.deepEqual(cover.focus, { x: 40, y: 30 });
  assert.deepEqual(cover.mobileFocus, { x: 55, y: 20 });
  assert.equal(cover.credit, 'Cover: December Social');
  assert.equal(prisma.calls.length, 0);
});

test('featured photo when the page already has the gallery', async () => {
  const prisma = fakePrisma([]);
  const event = { ...january, featuredPhotoIds: ['p2', 'p1'] };
  const photos = [{ id: 'p1', src: 'https://photos.example/p1.jpg' }, { id: 'p2', src: 'https://photos.example/p2.jpg', srcSet: 'x 1080w' }];
  const cover = await coverForEvent(event, { prisma, photos });
  assert.equal(cover.source, 'featured');
  assert.equal(cover.url, 'https://photos.example/p2.jpg');
  assert.equal(cover.srcSet, 'x 1080w');
  assert.equal(prisma.calls.length, 0);
});

test('else the last earlier night at the same venue', async () => {
  const prisma = fakePrisma([december, october, elsewhere]);
  const cover = await coverForEvent(january, { prisma, now });
  assert.equal(cover.source, 'venue');
  assert.equal(cover.url, 'https://photos.example/dec.jpg');
  assert.equal(cover.credit, 'Cover: December Social at The Lodge');
  assert.equal(cover.from.id, 'dec');
  assert.equal(prisma.calls.length, 1);
  // Featured ids without the gallery photos skip straight to the venue.
  assert.equal((await coverForEvent({ ...january, featuredPhotoIds: ['p1'] }, { prisma, now })).source, 'venue');
});

test('else nothing', async () => {
  assert.equal(await coverForEvent({ ...january, location: 'Somewhere new' }, { prisma: fakePrisma([december]) }), null);
  assert.equal(await coverForEvent({ ...january, location: null }, { prisma: fakePrisma([december]) }), null);
  // Only earlier nights count.
  assert.equal(await coverForEvent({ ...january, startTime: new Date('2026-09-01T18:00:00Z') }, { prisma: fakePrisma([december, october]) }), null);
  assert.equal(await coverForEvent(null), null);
});

test('many at once: one query', async () => {
  const prisma = fakePrisma([december, october, elsewhere]);
  const novemberAtLodge = { ...january, id: 'nov', startTime: new Date('2026-11-12T19:00:00Z') };
  const covers = await coversForEvents([january, december, novemberAtLodge, { ...january, id: 'x', location: null }], { prisma, now });
  assert.equal(prisma.calls.length, 1);
  assert.equal(covers.get('jan').from.id, 'dec');
  assert.equal(covers.get('dec').source, 'own');
  assert.equal(covers.get('nov').from.id, 'oct');
  assert.equal(covers.get('x'), null);
});

test('credits: own, venue', async () => {
  const covers = await coversForEvents([december, january], { prisma: fakePrisma([december, october]), now });
  assert.equal(covers.get('dec').credit, 'Cover: December Social');
  assert.equal(covers.get('jan').credit, 'Cover: December Social at The Lodge');
});

test('the club cover for a night still to come, the same from either function', async () => {
  const home = { heroCaption: 'From our last social', heroPhoto: { src: 'https://photos.example/club.jpg', focus: { x: 30, y: 40 } } };
  const withClub = (rows) => ({
    ...fakePrisma(rows),
    globalSetting: { async findUnique() { return { value: JSON.stringify(home) }; } }
  });
  const now = new Date('2026-12-01T12:00:00Z');
  const somewhereNew = { ...january, id: 'new', location: 'Somewhere new' };
  const one = await coverForEvent(somewhereNew, { prisma: withClub([december]), now });
  const many = await coversForEvents([somewhereNew], { prisma: withClub([december]), now });
  assert.equal(one.source, 'club');
  assert.deepEqual(many.get('new'), one);
  assert.equal(one.credit, 'Cover: From our last social');
  assert.deepEqual(one.focus, { x: 30, y: 40 });
  // A night that has happened keeps the placeholder.
  const past = { ...somewhereNew, startTime: new Date('2026-11-01T19:00:00Z') };
  assert.equal(await coverForEvent(past, { prisma: withClub([]), now }), null);
  assert.equal((await coversForEvents([past], { prisma: withClub([]), now })).get('new'), null);
});

test('a night that has happened never borrows: own cover, featured photo, else the placeholder', async () => {
  // Summer at The Lodge, after Spring at The Lodge (which has a cover).
  const later = new Date('2027-03-01T12:00:00Z');
  const summer = { ...january, id: 'summer', title: 'Summer Social', startTime: new Date('2027-02-10T19:00:00Z') };
  const prisma = fakePrisma([december, october]);
  assert.equal(await coverForEvent(summer, { prisma, now: later }), null);
  assert.equal(prisma.calls.length, 0);
  const many = await coversForEvents([summer, december], { prisma, now: later });
  assert.equal(many.get('summer'), null);
  assert.equal(many.get('dec').source, 'own');
  assert.equal(prisma.calls.length, 0);
  // Its own featured photo still counts.
  const photos = [{ id: 'p1', src: 'https://photos.example/p1.jpg' }];
  const featured = { ...summer, featuredPhotoIds: ['p1'] };
  assert.equal((await coverForEvent(featured, { prisma, photos, now: later })).source, 'featured');
  assert.equal((await coversForEvents([featured], { prisma, photosByEvent: { summer: photos }, now: later })).get('summer').source, 'featured');
  // The same night, still to come, borrows December's.
  assert.equal((await coverForEvent(summer, { prisma, now })).from.id, 'dec');
});

test('test nights never lend their cover', async () => {
  const testNight = { ...december, id: 'test', title: 'E2E test event (ignore)', startTime: new Date('2026-12-20T19:00:00Z'), isTest: true };
  const prisma = fakePrisma([testNight, december, october]);
  // January would borrow the test night's (the latest at the venue); it gets December's.
  assert.equal((await coverForEvent(january, { prisma, now })).from.id, 'dec');
  assert.equal((await coversForEvents([january], { prisma, now })).get('jan').from.id, 'dec');
  assert.ok(prisma.calls.every((where) => where.isTest === false));
});
