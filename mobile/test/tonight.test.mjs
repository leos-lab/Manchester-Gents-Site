// The app's src/lib/tonight.js is a copy of the website's lib/tonight.js
// (same sentences on both). These tests fail as soon as the two drift apart,
// then check a few sentences through the app's copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as app from '../src/lib/tonight.js';
import * as site from '../../lib/tonight.js';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
// The copy's first line is its "keep identical" note; everything after it must match.
const body = (text) => text.replace(/^\/\/ keep identical to \/lib\/tonight\.js.*\n/, '');

test('src/lib/tonight.js is identical to /lib/tonight.js (apart from its header line)', () => {
  const copy = read('../src/lib/tonight.js');
  assert.match(copy.split('\n')[0], /^\/\/ keep identical to \/lib\/tonight\.js/, 'the copy starts with its "keep identical" header');
  assert.equal(body(copy), read('../../lib/tonight.js'), 'mobile/src/lib/tonight.js differs from lib/tonight.js: copy the website file over again');
});

test('the same exports, with the same function bodies', () => {
  assert.deepEqual(Object.keys(app).sort(), Object.keys(site).sort());
  for (const name of Object.keys(site)) {
    if (typeof site[name] === 'function') {
      assert.equal(String(app[name]), String(site[name]), `${name}() differs between the copies`);
    } else {
      assert.deepEqual(app[name], site[name], `${name} differs between the copies`);
    }
  }
});

// Thursday 14 January 2027, 7pm GMT.
const january = {
  id: 'jan',
  title: 'January Social',
  location: 'The Lodge, Spinningfields',
  startTime: '2027-01-14T19:00:00Z',
  createdAt: '2026-11-01T10:00:00Z'
};
const at = (iso) => new Date(iso);

test('weeks before: the countdown in words, with a first name', () => {
  const s = app.nightSentence(january, at('2026-12-29T10:00:00Z'), { firstName: 'Alfie' });
  assert.equal(s.phase, 'announced');
  assert.equal(s.sentence, 'Sixteen days until the January Social, Alfie.');
  assert.equal(s.sub, 'Thursday 14 January 2027 at The Lodge, Spinningfields, from seven.');
});

test('the week of, tomorrow, the morning of', () => {
  assert.equal(app.nightSentence(january, at('2027-01-11T09:00:00Z')).sentence, 'This Thursday: the January Social.');
  assert.equal(app.nightSentence(january, at('2027-01-13T09:00:00Z')).sentence, 'Tomorrow: the January Social.');
  assert.equal(app.nightSentence(january, at('2027-01-14T09:00:00Z')).sentence, 'Tonight: the January Social.');
});

test('on the night, and into the small hours', () => {
  const s = app.nightSentence(january, at('2027-01-14T18:30:00Z'));
  assert.equal(s.phase, 'tonight');
  assert.equal(s.sentence, 'Tonight at The Lodge, from seven.');
  assert.equal(s.sub, 'Doors at seven, The Lodge, Spinningfields.');
  assert.equal(app.nightPhase(january, at('2027-01-15T01:30:00Z')), 'tonight');
});

test('the morning after, with photos, then gone after three days', () => {
  const s = app.nightSentence(january, at('2027-01-15T09:00:00Z'), { photoCount: 112 });
  assert.equal(s.sentence, 'Last night: 112 photos from the January Social.');
  assert.equal(app.nightSentence(january, at('2027-01-17T09:00:00Z')).sentence, 'On Thursday: the January Social.');
  assert.equal(app.nightSentence(january, at('2027-01-19T09:00:00Z')), null);
});

test('British Summer Time: 7.30pm BST is half past seven', () => {
  const summer = { title: 'Summer Garden Party', location: 'Hotel Gotham', startTime: '2027-07-22T18:30:00Z' };
  assert.equal(app.nightSentence(summer, at('2027-07-22T17:00:00Z')).sentence, 'Tonight at Hotel Gotham, from half past seven.');
});
