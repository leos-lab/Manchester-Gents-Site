// The migration that clears the browser types saved with subscriptions before:
// data only, as code already live still names the column.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the migration only clears the saved User-Agents', () => {
  const sql = readFileSync(new URL('../prisma/migrations/20261224130000_web_push_forget_user_agent/migration.sql', import.meta.url), 'utf8');
  const statements = sql.replace(/^\s*--.*$/gm, '').trim();
  assert.equal(statements, 'UPDATE "WebPushSubscription" SET "userAgent" = NULL WHERE "userAgent" IS NOT NULL;');
});
