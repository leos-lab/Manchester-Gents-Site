// Unit tests for lib/memberCounts.js (npm run test:unit): one definition of a
// member, a new member and "hasn't replied" for every count organisers see.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MEMBER_WHERE, WRITE_TO_WHERE, NEW_MEMBER_DAYS, isNewMember, newMembersWhere, notRepliedWhere } from '../lib/memberCounts.js';
import { isNewThisWeek } from '../lib/memberWall.js';

const now = new Date('2026-12-01T12:00:00Z');
const daysAgo = (n) => new Date(now.getTime() - n * 86_400_000);

test('new members: the last 7 days, placeholders left out', () => {
  assert.equal(NEW_MEMBER_DAYS, 7);
  assert.equal(isNewMember({ createdAt: daysAgo(3) }, now), true);
  assert.equal(isNewMember({ createdAt: daysAgo(10) }, now), false);
  assert.equal(isNewMember({ createdAt: daysAgo(3), isPlaceholder: true }, now), false);
  assert.deepEqual(newMembersWhere(now), { isPlaceholder: false, createdAt: { gte: daysAgo(7) } });
});

test('the members wall uses the same window', () => {
  for (const days of [1, 6.9, 7.1, 13]) {
    assert.equal(isNewThisWeek(daysAgo(days), now), isNewMember({ createdAt: daysAgo(days) }, now), `${days} days`);
  }
});

test("hasn't replied: members with no place or waiting-list place, any role", () => {
  assert.deepEqual(MEMBER_WHERE, { isPlaceholder: false });
  assert.deepEqual(WRITE_TO_WHERE, { isPlaceholder: false, under18At: null });
  assert.deepEqual(notRepliedWhere('e1'), {
    ...WRITE_TO_WHERE,
    eventsSignedUp: { none: { eventId: 'e1', status: { in: ['CONFIRMED', 'WAITLISTED'] } } }
  });
});
