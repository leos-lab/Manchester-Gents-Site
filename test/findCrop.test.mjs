// Finding where a circular crop was cut from (npm run test:unit), on made-up
// pictures: scripts/square-reference-photos.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { findCrop, squareFrom } from '../scripts/lib/findCrop.mjs';
import { sameCopy, squareReferencePhotos, undoSquares, unusedCircles } from '../scripts/square-reference-photos.mjs';

// A made-up picture: overlapping soft discs, the same every time.
function picture(w, h, seed) {
  let n = seed;
  const next = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const disc = () => `<circle cx="${next() * w}" cy="${next() * h}" r="${20 + (next() * w) / 7}" fill="rgb(${[0, 0, 0].map(() => Math.floor(next() * 255))})" opacity=".6"/>`;
  return sharp(Buffer.from(`<svg width="${w}" height="${h}"><rect width="100%" height="100%" fill="#456"/>${Array.from({ length: 90 }, disc).join('')}</svg>`));
}
// As the old cropper saved them: a 400 px circle on a see-through square.
const circle = async (image, box) =>
  sharp(await image.extract({ left: box.left, top: box.top, width: box.size, height: box.size }).resize(400, 400).png().toBuffer())
    .composite([{ input: Buffer.from('<svg width="400" height="400"><circle cx="200" cy="200" r="200"/></svg>'), blend: 'dest-in' }])
    .png()
    .toBuffer();
const near = (found, box) => {
  for (const key of ['left', 'top', 'size']) assert.ok(Math.abs(found[key] - box[key]) < box.size * 0.02, `${key}: ${found[key]}, not ${box[key]}`);
};

test('finds the square, upright or stored on its side', async () => {
  const box = { left: 240, top: 310, size: 700 };
  const upright = await picture(1200, 1600, 7).jpeg({ quality: 85 }).toBuffer();
  const crop = await circle(sharp(upright), box);
  near(await findCrop(upright, crop), box);

  // A phone's photo: stored on its side, with a note saying how to turn it.
  const onItsSide = await sharp(upright).rotate(270).withMetadata({ orientation: 6 }).jpeg({ quality: 90 }).toBuffer();
  near(await findCrop(onItsSide, crop), box);
});

test('the square it cuts has real corners', async () => {
  const box = { left: 100, top: 60, size: 500 };
  const original = await picture(900, 800, 11).jpeg().toBuffer();
  const square = await squareFrom(original, await findCrop(original, await circle(sharp(original), box)));
  const { width, height, format, hasAlpha } = await sharp(square).metadata();
  assert.deepEqual([width, height, format, hasAlpha], [width, width, 'jpeg', false]);
  const { data } = await sharp(square).extract({ left: 0, top: 0, width: 4, height: 4 }).raw().toBuffer({ resolveWithObject: true });
  assert.ok(Math.max(...data) > 30, 'the corner isn’t black');
});

test('another picture altogether: null', async () => {
  const crop = await circle(picture(900, 900, 3), { left: 50, top: 50, size: 700 });
  assert.equal(await findCrop(await picture(1000, 1300, 99).jpeg().toBuffer(), crop), null);
});

test('the script: a dry run changes nothing; then circles become squares, and can be put back', async () => {
  const box = { left: 90, top: 120, size: 600 };
  const whole = await picture(900, 1100, 21).jpeg().toBuffer();
  const files = {
    circle: { type: 'image/png', bytes: await circle(sharp(whole), box) },
    whole: { type: 'image/jpeg', bytes: whole },
    square: { type: 'image/jpeg', bytes: whole },
    other: { type: 'image/jpeg', bytes: await picture(900, 900, 77).jpeg().toBuffer() }
  };
  const people = [
    { id: 'round', profilePhotoUrl: 'pinstripe:circle', profilePhotoOriginalUrl: 'pinstripe:whole' },
    { id: 'square', profilePhotoUrl: 'pinstripe:square', profilePhotoOriginalUrl: 'pinstripe:whole' },
    { id: 'same', profilePhotoUrl: 'pinstripe:whole', profilePhotoOriginalUrl: 'pinstripe:whole' },
    { id: 'elsewhere', profilePhotoUrl: 'https://old.example/a.png', profilePhotoOriginalUrl: 'https://old.example/b.jpg' },
    { id: 'mismatched', profilePhotoUrl: 'pinstripe:circle', profilePhotoOriginalUrl: 'pinstripe:other' },
    { id: 'lost', profilePhotoUrl: 'pinstripe:circle', profilePhotoOriginalUrl: 'pinstripe:gone' }
  ];
  const before = structuredClone(people);
  const db = {
    user: {
      findMany: async () => people.map((p) => ({ ...p })),
      updateMany: async ({ where, data }) => {
        const found = people.filter((p) => p.id === where.id && p.profilePhotoUrl === where.profilePhotoUrl);
        found.forEach((p) => Object.assign(p, data));
        return { count: found.length };
      },
      count: async ({ where }) => people.filter((p) => where.OR.some((or) => Object.entries(or).every(([k, v]) => p[k] === v))).length
    }
  };
  const uploads = [];
  const photos = {
    read: async (id) => files[id] || Promise.reject(new Error('404')),
    upload: async (memberId, bytes) => uploads.push({ memberId, bytes }) && 'made'
  };
  const quiet = console.error;
  console.error = () => {};
  try {
    const dry = await squareReferencePhotos(db, photos);
    assert.deepEqual([dry.circles, dry.changes.length, dry.unmatched, dry.failed], [3, 1, 1, 1]);
    assert.deepEqual(people, before);
    assert.equal(uploads.length, 0);

    // If a change can't be noted down for undoing, it isn't made.
    await assert.rejects(squareReferencePhotos(db, photos, { yes: true, onChange: () => { throw new Error('disk full'); } }), /disk full/);
    assert.deepEqual(people, before);
    uploads.length = 0;

    const { changes } = await squareReferencePhotos(db, photos, { yes: true });
    assert.deepEqual(changes, [{ userId: 'round', from: 'pinstripe:circle', to: 'pinstripe:made' }]);
    assert.equal(uploads[0].memberId, 'round');
    assert.equal((await sharp(uploads[0].bytes).metadata()).hasAlpha, false);
    assert.equal(people[0].profilePhotoOriginalUrl, 'pinstripe:whole');
    // Two others still use that circle, so it isn't one to delete.
    assert.deepEqual(await unusedCircles(db, changes), []);

    assert.equal(await undoSquares(db, changes), 1);
    assert.deepEqual(people, before);
  } finally {
    console.error = quiet;
  }
});

test('the script only works on one copy of the site at a time', () => {
  for (const [database, site] of [['manchester_gents_dev', 'manchestergents-dev'], ['manchester_gents_uat', 'manchestergents-uat'], ['manchester_gents_prod', 'manchestergents'], ['manchester_gents', 'manchestergents']]) {
    assert.equal(sameCopy(database, site), true, database);
  }
  assert.equal(sameCopy('manchester_gents_dev', 'manchestergents'), false);
  assert.equal(sameCopy('manchester_gents_uat', 'manchestergents-dev'), false);
  assert.equal(sameCopy('manchester_gents_prod', 'manchestergents-uat'), false);
});
