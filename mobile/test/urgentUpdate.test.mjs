// "Apply now" for over-the-air updates (src/lib/urgentUpdate.js): an urgent
// update reloads the app on return to the front after 30 s or more away,
// never while a message is being written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { URGENT_MIN_AWAY_MS, isUrgentManifest, urgentUpdateStep } from '../src/lib/urgentUpdate.js';

const urgent = { id: 'u1', metadata: { urgent: true, message: 'Fix' } };
const normal = { id: 'u2', metadata: { urgent: false } };

// Runs a sequence of [state, atMs] changes; returns the times it reloaded.
function run(changes, update) {
  let awaySince = null;
  const reloads = [];
  for (const [nextState, now, extra] of changes) {
    const step = urgentUpdateStep({ awaySince, nextState, now, ...update, ...extra });
    awaySince = step.awaySince;
    if (step.reload) reloads.push(now);
  }
  return reloads;
}

test('urgent flag: only metadata.urgent === true', () => {
  assert.equal(isUrgentManifest(urgent), true);
  assert.equal(isUrgentManifest(normal), false);
  assert.equal(isUrgentManifest({ metadata: { urgent: 'true' } }), false);
  assert.equal(isUrgentManifest({}), false);
  assert.equal(isUrgentManifest(undefined), false);
  assert.equal(URGENT_MIN_AWAY_MS, 30_000);
});

test('reloads on return after 30 s away with an urgent update waiting', () => {
  const pending = { isUpdatePending: true, manifest: urgent };
  assert.deepEqual(
    run(
      [
        ['background', 0],
        ['active', 30_000]
      ],
      pending
    ),
    [30_000]
  );
  assert.deepEqual(
    run(
      [
        ['inactive', 0],
        ['background', 500],
        ['active', 45_000]
      ],
      pending
    ),
    [45_000],
    'away counts from the first non-active state'
  );
});

test('not after less than 30 s away', () => {
  const pending = { isUpdatePending: true, manifest: urgent };
  assert.deepEqual(
    run(
      [
        ['background', 0],
        ['active', 29_999]
      ],
      pending
    ),
    []
  );
  // A short trip away doesn't add up with the next one.
  assert.deepEqual(
    run(
      [
        ['background', 0],
        ['active', 20_000],
        ['background', 21_000],
        ['active', 41_000]
      ],
      pending
    ),
    []
  );
});

test('not for a normal update, or with nothing downloaded', () => {
  assert.deepEqual(
    run(
      [
        ['background', 0],
        ['active', 60_000]
      ],
      { isUpdatePending: true, manifest: normal }
    ),
    []
  );
  assert.deepEqual(
    run(
      [
        ['background', 0],
        ['active', 60_000]
      ],
      { isUpdatePending: false, manifest: urgent }
    ),
    []
  );
  assert.deepEqual(
    run(
      [
        ['background', 0],
        ['active', 60_000]
      ],
      { isUpdatePending: true, manifest: undefined }
    ),
    []
  );
});

test('waits while a message is being written, then applies on a later return', () => {
  const pending = { isUpdatePending: true, manifest: urgent };
  const reloads = run(
    [
      ['background', 0, { hasDrafts: true }],
      ['active', 60_000, { hasDrafts: true }],
      ['background', 70_000],
      ['active', 110_000]
    ],
    pending
  );
  assert.deepEqual(reloads, [110_000]);
});

test('active to active (no time away) never reloads', () => {
  assert.deepEqual(
    run(
      [
        ['active', 0],
        ['active', 100_000]
      ],
      { isUpdatePending: true, manifest: urgent }
    ),
    []
  );
});
