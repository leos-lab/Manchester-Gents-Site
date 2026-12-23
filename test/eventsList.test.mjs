// The public list of nights, GET /api/events (npm run test:unit): anyone can
// read it, so it leaves out what only members may see, and test nights.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, db, load } from './helpers/site.mjs';

const { GET } = await load('app/api/events/route.js');

test('the public list asks for published, real nights and leaves out members-only photo ids', async () => {
  let query;
  db.event = { findMany: async (q) => { query = q; return [{ id: 'n1', title: 'A night' }]; } };
  const res = await call(GET, {});
  assert.equal(res.status, 200);
  assert.deepEqual(query.where, { published: true, isTest: false });
  // Pinstripe serves a photo to anyone who has its id.
  assert.equal(query.omit.featuredPhotoIds, true);
  assert.equal(query.omit.galleryUrl, true);
});
