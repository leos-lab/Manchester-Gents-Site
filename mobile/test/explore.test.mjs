// The Members tab: which rows show, in what order, and what a search covers
// (src/lib/explore.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exploreShelves, listTitle, searchedFilter } from '../src/lib/explore.js';

const people = (n) => ({ members: Array.from({ length: n }, (_, i) => ({ id: String(i) })), total: n });
const next = { id: 'n1', title: '2027 Winter Event' };

test('going to the next night, then gents you’ve met, then new members', () => {
  const shelves = exploreShelves({ going: { ...people(3), nextNight: next }, met: people(2), new: people(1) });
  assert.deepEqual(
    shelves.map((s) => [s.filter, s.title]),
    [
      ['going', 'Going to the 2027 Winter Event'],
      ['met', 'Gents you’ve met'],
      ['new', 'New members']
    ]
  );
  assert.equal(shelves[0].members.length, 3);
});

test('the first row follows the next night, and a row with nobody in it isn’t there', () => {
  const lodge = { id: 'n2', title: 'Lodge Social' };
  assert.equal(exploreShelves({ going: { ...people(1), nextNight: lodge } })[0].title, 'Going to the Lodge Social');
  assert.deepEqual(exploreShelves({ going: { ...people(0), nextNight: next }, met: people(0), new: people(2) }).map((s) => s.filter), ['new']);
  // No night to come: the server answers "going" with everyone.
  assert.deepEqual(exploreShelves({ going: { ...people(9), filter: 'everyone', nextNight: null }, met: people(1) }).map((s) => s.filter), ['met']);
  // One that couldn't load leaves the others.
  assert.deepEqual(exploreShelves({ going: null, met: people(1), new: null }).map((s) => s.filter), ['met']);
  assert.deepEqual(exploreShelves({}), []);
});

test('a list’s title', () => {
  assert.equal(listTitle('met', null), 'Gents you’ve met');
  assert.equal(listTitle('going', next), 'Going to the 2027 Winter Event');
  assert.equal(listTitle('everyone', next), 'Everyone');
});

test('a search covers everyone, from any list', () => {
  assert.equal(searchedFilter('met', 'mar'), 'everyone');
  assert.equal(searchedFilter('met', ''), 'met');
});
