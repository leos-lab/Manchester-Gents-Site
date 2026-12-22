import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRefusedAddress } from '../lib/mailErrors.js';

test('a 55x answer to RCPT TO is a refused address', () => {
  assert.equal(isRefusedAddress(new Error('Can\'t send mail - all recipients were rejected: 550 5.7.1 <l@test.com>: Recipient address rejected (RCPT TO)')), true);
  assert.equal(isRefusedAddress(new Error('RCPT TO:<x@example.org> failed: 553 mailbox name not allowed')), true);
});

test('timeouts, 4xx and other failures are worth a retry', () => {
  assert.equal(isRefusedAddress(new Error('RCPT TO:<x@example.org> failed: 450 mailbox busy')), false);
  assert.equal(isRefusedAddress(new Error('Connection timeout')), false);
  assert.equal(isRefusedAddress(new Error('550 something unrelated to a recipient')), false);
  assert.equal(isRefusedAddress(null), false);
});
