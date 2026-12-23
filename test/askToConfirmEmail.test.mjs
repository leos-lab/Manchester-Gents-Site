// The launch-day script that asks existing members to confirm their email.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askToConfirm } from '../scripts/ask-to-confirm-email.mjs';

const database = (name) => {
  const writes = [];
  return {
    writes,
    $queryRawUnsafe: async (sql) => (sql.includes('current_database') ? [{ name }] : [{ count: 135 }]),
    $executeRawUnsafe: async (sql) => (writes.push(sql), 135)
  };
};

test('only ever the live database', async () => {
  for (const name of ['manchester_gents_uat', 'manchester_gents_dev', 'manchester_gents_prod_copy']) {
    const db = database(name);
    await assert.rejects(askToConfirm(db, { yes: true }), /only for manchester_gents_prod/);
    assert.deepEqual(db.writes, []);
  }
});

test('without --yes it only counts', async () => {
  const db = database('manchester_gents_prod');
  assert.deepEqual(await askToConfirm(db), { found: 135, changed: 0 });
  assert.deepEqual(await askToConfirm(db, { undo: true }), { found: 135, changed: 0 });
  assert.deepEqual(db.writes, []);
});

test('asks only those nobody has asked, and undo only lets in those still waiting', async () => {
  const db = database('manchester_gents_prod');
  await askToConfirm(db, { yes: true });
  await askToConfirm(db, { yes: true, undo: true });
  const [ask, undo] = db.writes;
  assert.match(ask, /SET "emailVerifiedAt" = NULL WHERE NOT "isPlaceholder" AND NOT "isTest" AND "emailVerifiedAt" = "createdAt"$/);
  assert.match(undo, /SET "emailVerifiedAt" = "createdAt" WHERE NOT "isPlaceholder" AND NOT "isTest" AND "emailVerifiedAt" IS NULL AND "welcomeEmailSentAt" = "createdAt"$/);
});
