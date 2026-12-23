// Unit tests for lib/memberWall.js (npm run test:unit): the members wall's
// note, filters and order, shared by /members and GET /api/v1/members.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNewThisWeek, joinedLabel, sortWall, wallFilter, wallNames, wallNote } from '../lib/memberWall.js';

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

test('sortWall: members with a photo come first, in each order', () => {
  const people = [
    { name: 'Alfie', memberSince: daysAgo(9), avatarUrl: null },
    { name: 'charlie', memberSince: daysAgo(1), avatarUrl: 'c.jpg' },
    { name: 'bertie', memberSince: daysAgo(3), avatarUrl: null },
    { name: 'Dev', memberSince: daysAgo(5), avatarUrl: 'd.jpg' }
  ];
  assert.deepEqual(sortWall(people, 'everyone').map((p) => p.name), ['charlie', 'Dev', 'Alfie', 'bertie']);
  assert.deepEqual(sortWall(people, 'new').map((p) => p.name), ['charlie', 'Dev', 'bertie', 'Alfie']);
});

test('wallNames: handles for clashing or punctuation names, else the name', () => {
  const ig = (handle) => ({ handle });
  const names = wallNames([
    { id: '1', name: 'Alex', instagram: ig('alex_m') },
    { id: '2', name: 'alex', instagram: ig('alexj') },
    { id: '3', name: 'Alex', instagram: ig('noinsta_123') },
    { id: '4', name: '…', instagram: ig('dots') },
    { id: '5', name: '…', instagram: null },
    { id: '6', name: 'Bertie', instagram: ig('bertie') }
  ]);
  assert.equal(names.get('1'), '@alex_m');
  assert.equal(names.get('2'), '@alexj');
  assert.equal(names.get('3'), 'Alex');
  assert.equal(names.get('4'), '@dots');
  assert.equal(names.get('5'), 'A member');
  assert.equal(names.get('6'), 'Bertie');
});

test('wallNames: every shown name is different', () => {
  const ig = (handle) => ({ handle });
  const people = [
    { id: '1', name: 'Alex', instagram: ig('alex_m'), memberSince: '2026-03-10T12:00:00Z' },
    { id: '2', name: 'Alex', instagram: null, memberSince: '2026-11-20T12:00:00Z' },
    { id: '3', name: 'alex', instagram: ig('noinsta_9'), memberSince: '2025-06-01T12:00:00Z' },
    { id: '4', name: 'Alex', instagram: null, memberSince: '2026-11-02T12:00:00Z' },
    { id: '5', name: '…', instagram: null, memberSince: '2026-01-05T12:00:00Z' },
    { id: '6', name: '.', instagram: null, memberSince: '2026-02-05T12:00:00Z' }
  ];
  const names = wallNames(people);
  assert.equal(names.get('1'), '@alex_m');
  assert.equal(names.get('2'), 'Alex, joined 20 Nov 2026');
  assert.equal(names.get('3'), 'alex, joined Jun 2025');
  assert.equal(names.get('4'), 'Alex, joined 2 Nov 2026');
  assert.equal(names.get('5'), 'A member, joined Jan 2026');
  assert.equal(names.get('6'), 'A member, joined Feb 2026');
  const shown = [...names.values()].map((n) => n.toLowerCase());
  assert.equal(new Set(shown).size, shown.length);
  // Same name, same day, no handle: a number as a last resort.
  const twins = wallNames([
    { id: 'x', name: 'Sam', instagram: null, memberSince: '2026-05-01T12:00:00Z' },
    { id: 'y', name: 'Sam', instagram: null, memberSince: '2026-05-01T18:00:00Z' }
  ]);
  assert.deepEqual([...twins.values()], ['Sam, joined 1 May 2026', 'Sam, joined 1 May 2026 (2)']);
});

test('sortWall: by the name the wall shows, so handles sort where they appear', () => {
  const ig = (handle) => ({ handle });
  const people = [
    { id: 'a1', name: 'Alex', instagram: ig('zed_alex'), memberSince: daysAgo(40) },
    { id: 'a2', name: 'Alex', instagram: ig('dapperdave78'), memberSince: daysAgo(50) },
    { id: 'b', name: 'Bertie', instagram: ig('bertie'), memberSince: daysAgo(60) },
    { id: 'c', name: 'Charlie', instagram: null, memberSince: daysAgo(70), avatarUrl: 'c.jpg' },
    { id: 'e', name: 'Ed', instagram: null, memberSince: daysAgo(80) }
  ];
  const names = wallNames(people);
  const order = sortWall(people, 'everyone').map((p) => names.get(p.id));
  // Photos first, then A-Z by what each tile says: @dapperdave78 among the D's, @zed_alex last.
  assert.deepEqual(order, ['Charlie', 'Bertie', '@dapperdave78', 'Ed', '@zed_alex']);
  // The same order with the names passed in.
  assert.deepEqual(sortWall(people, 'everyone', names).map((p) => p.id), ['c', 'b', 'a2', 'e', 'a1']);
  // New stays newest first.
  assert.deepEqual(sortWall(people, 'new').map((p) => p.id), ['c', 'a1', 'a2', 'b', 'e']);
});
