// Unit tests for lib/memberWall.js (npm run test:unit): the members wall's
// note, filters and order, shared by /members and GET /api/v1/members.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewThisWeek, joinedLabel, sortWall, wallFilter, wallNote } from '../lib/memberWall.js';

const now = new Date('2026-12-01T12:00:00Z');
const daysAgo = (n) => new Date(now.getTime() - n * 86_400_000).toISOString();

test('wallNote: new, recently joined, nights, team, none', () => {
  assert.equal(wallNote({ memberSince: daysAgo(2) }, 5, now), 'New this week');
  assert.equal(wallNote({ memberSince: daysAgo(20) }, 0, now), 'Joined in November');
  assert.equal(wallNote({ memberSince: daysAgo(200) }, 1, now), '1 night');
  assert.equal(wallNote({ memberSince: daysAgo(200) }, 4, now), '4 nights');
  assert.equal(wallNote({ memberSince: daysAgo(200), isAdmin: true }, 0, now), 'On the team');
  assert.equal(wallNote({ memberSince: daysAgo(200) }, 0, now), 'No nights yet');
});

test('joinedLabel uses London time; isNewThisWeek is seven days', () => {
  assert.equal(joinedLabel('2026-10-31T23:30:00Z'), 'October 2026');
  assert.equal(joinedLabel('2026-06-30T23:30:00Z'), 'July 2026'); // BST
  assert.equal(joinedLabel(null), null);
  assert.equal(isNewThisWeek(daysAgo(6.9), now), true);
  assert.equal(isNewThisWeek(daysAgo(7.1), now), false);
});

test('wallFilter: known filters, website alias, default', () => {
  assert.equal(wallFilter('met'), 'met');
  assert.equal(wallFilter('NEW'), 'new');
  assert.equal(wallFilter('next'), 'going');
  assert.equal(wallFilter('going'), 'going');
  assert.equal(wallFilter('nonsense'), 'everyone');
  assert.equal(wallFilter(null), 'everyone');
});

test('sortWall: by name, or newest first for New', () => {
  const people = [
    { name: 'charlie', memberSince: daysAgo(1) },
    { name: 'Alfie', memberSince: daysAgo(9) },
    { name: 'bertie', memberSince: daysAgo(3) }
  ];
  assert.deepEqual(sortWall(people, 'everyone').map((p) => p.name), ['Alfie', 'bertie', 'charlie']);
  assert.deepEqual(sortWall(people, 'new').map((p) => p.name), ['charlie', 'bertie', 'Alfie']);
});
