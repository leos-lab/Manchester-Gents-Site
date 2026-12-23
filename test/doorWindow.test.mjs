// "On the door" is there from 7 days before a night starts until 7 days after
// it ends, on the website (lib/doorWindow.js) and in the app (its own copy).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as web from '../lib/doorWindow.js';
import * as app from '../mobile/src/lib/door.js';

const DAY = 86_400_000;
const MINUTE = 60_000;
const night = { id: 'winter', startTime: '2027-02-20T20:00:00Z', endTime: '2027-02-20T23:00:00Z' };
const start = Date.parse(night.startTime);
const end = Date.parse(night.endTime);

for (const [where, { isDoorOpen, doorEvent }] of Object.entries({ website: web, app })) {
  test(`${where}: opens 7 days before the start, closes 7 days after the end`, () => {
    for (const [now, open] of [
      [start - 7 * DAY - MINUTE, false],
      [start - 7 * DAY, true],
      [start, true],
      [end + 7 * DAY, true],
      [end + 7 * DAY + MINUTE, false]
    ]) {
      assert.equal(isDoorOpen(night, now), open, new Date(now).toISOString());
      assert.equal(isDoorOpen(night, new Date(now)), open);
    }
  });

  test(`${where}: no end time counts from the start; no date is never open`, () => {
    const noEnd = { startTime: new Date(start), endTime: null };
    assert.equal(isDoorOpen(noEnd, start + 7 * DAY), true);
    assert.equal(isDoorOpen(noEnd, start + 7 * DAY + MINUTE), false);
    for (const bad of [null, {}, { startTime: null }, { startTime: 'soon' }]) assert.equal(isDoorOpen(bad, start), false);
  });

  test(`${where}: "On the door" goes to the nearest open night, never a draft`, () => {
    const spring = { id: 'spring', startTime: '2027-04-24T19:00:00Z' };
    const draft = { id: 'draft', startTime: night.startTime, published: false };
    assert.equal(doorEvent([spring, draft, night], start - DAY).id, 'winter');
    // The bug: weeks ahead it named the night after the next one.
    assert.equal(doorEvent([night, spring], start - 30 * DAY), null);
    const nextWeek = { id: 'next', startTime: new Date(start + 5 * DAY) };
    assert.equal(doorEvent([nextWeek, night], start + DAY).id, 'winter');
    assert.equal(doorEvent([nextWeek, night], start + 4 * DAY).id, 'next');
  });
}
