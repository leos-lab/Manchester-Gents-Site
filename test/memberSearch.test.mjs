// Unit tests for lib/memberSearch.js (npm run test:unit): finding members by
// name or Instagram username. `matches` runs the Prisma conditions on plain
// objects.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminMemberSearch, memberSearch, searchWords } from '../lib/memberSearch.js';

function matches(where, member) {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'AND') return value.every((w) => matches(w, member));
    if (key === 'OR') return value.some((w) => matches(w, member));
    if (typeof value === 'boolean') return member[key] === value;
    assert.equal(value.mode, 'insensitive');
    return String(member[key] ?? '').toLowerCase().includes(value.contains.toLowerCase());
  });
}
const finds = (q, member, search = memberSearch) => matches({ AND: search(q) }, member);

const bertie = { firstName: 'Bertie', lastName: 'E2E', preferredName: null, instagramHandle: 'bertie.mcr', shareFirstName: true, email: 'b@example.com' };
const quiet = { ...bertie, preferredName: 'Bert', shareFirstName: false };

test('a full name finds the member, in any case, spacing or order', () => {
  for (const q of ['Bertie E2E', 'bertie e2e', '  Bertie   E2E ', 'E2E Bertie', 'Bert E2']) assert.equal(finds(q, bertie), true, q);
});

test('one word, a username and a name with a username still work', () => {
  for (const q of ['Bertie', 'E2E', '@bertie.mcr', 'bertie.mcr', 'Bertie @bertie.mcr']) assert.equal(finds(q, bertie), true, q);
});

test('every word has to match', () => {
  assert.equal(finds('Bertie Jones', bertie), false);
  assert.equal(finds('Alfie E2E', bertie), false);
});

test('a surname the member doesn’t share is never confirmed, alone or in a full name', () => {
  assert.equal(finds('E2E', quiet), false);
  assert.equal(finds('Bertie E2E', quiet), false);
  assert.equal(finds('Bert', quiet), true);
  assert.equal(finds('Bertie E2E', quiet, adminMemberSearch), true); // admins see every name
  assert.equal(finds('Bertie b@example.com', quiet, adminMemberSearch), true);
});

test('searchWords: nothing typed, a bare @, and very long text', () => {
  assert.deepEqual(searchWords(''), []);
  assert.deepEqual(searchWords(null), []);
  assert.deepEqual(searchWords(' @ '), []);
  assert.equal(searchWords('a b c d e f g h i').length, 6);
});

test('only @ signs find nobody, and an empty box leaves the list alone', () => {
  for (const search of [memberSearch, adminMemberSearch]) {
    for (const q of ['@', '@ @', ' @  @ ']) assert.deepEqual(search(q), [{ id: { in: [] } }], q);
    for (const q of ['', '   ', null, undefined]) assert.deepEqual(search(q), []);
  }
});
