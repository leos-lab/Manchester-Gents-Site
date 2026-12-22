// npm run test:unit. A stub stands in for Prisma.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findEventByIdOrSlug } from '../lib/findEventByIdOrSlug.js';

const db = (rows) => {
  const calls = [];
  return {
    calls,
    event: {
      findFirst: async ({ where }) => {
        calls.push(where);
        return rows.find((r) => r.published === where.published && (where.id ? r.id === where.id : r.slug === where.slug)) || null;
      }
    }
  };
};
const rows = [
  { id: 'c1', slug: 'whisky-night', published: true },
  { id: 'c2', slug: 'draft-night', published: false }
];

test('finds a published night by id first, then by slug', async () => {
  const d = db(rows);
  assert.equal((await findEventByIdOrSlug(d, 'c1', {})).id, 'c1');
  assert.equal(d.calls.length, 1);
  assert.equal((await findEventByIdOrSlug(d, 'whisky-night', {})).id, 'c1');
  assert.equal(d.calls.length, 3);
});

test('an unpublished night answers the same by id or slug: not found', async () => {
  assert.equal(await findEventByIdOrSlug(db(rows), 'c2', {}), null);
  assert.equal(await findEventByIdOrSlug(db(rows), 'draft-night', {}), null);
});

test('empty, odd or over-long values find nothing and query nothing', async () => {
  const d = db(rows);
  for (const v of ['', '  ', null, undefined, 42, 'x'.repeat(201)]) assert.equal(await findEventByIdOrSlug(d, v, {}), null);
  assert.equal(d.calls.length, 0);
});
