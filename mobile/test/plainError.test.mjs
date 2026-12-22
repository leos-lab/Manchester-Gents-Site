import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_CONNECTION, plainError, TRY_AGAIN } from '../src/lib/plainError.js';

const error = (message, extra) => Object.assign(new Error(message), extra);

test('the phone’s own errors never reach a member', () => {
  for (const e of [
    error("Calling the 'getCurrentPositionAsync' function has failed → Caused by: … (kCLErrorDomain error 0.)", { code: 'ERR_LOCATION_UNAVAILABLE' }),
    error('The operation couldn’t be completed. (PHPhotosErrorDomain error 3300.)', { code: 'ERR_UNABLE_TO_SAVE' }),
    error('aborted', { code: 20 }),
    error('undefined is not a function'),
    undefined,
    null
  ]) {
    assert.equal(plainError(e), TRY_AGAIN);
    assert.equal(plainError(e, 'Something else.'), 'Something else.');
  }
});

test('no connection says so', () => {
  assert.equal(plainError(error('Timed out.', { code: 'timeout' })), NO_CONNECTION);
  assert.equal(plainError(error('Not connected.', { code: 'disconnected' })), NO_CONNECTION);
});

test('what our servers say to members is shown as it is; when they break, it isn’t', () => {
  assert.equal(plainError(error('Only group admins can do that.', { code: 'forbidden' })), 'Only group admins can do that.');
  assert.equal(plainError(error('That photo is too big.', { status: 413 })), 'That photo is too big.');
  assert.equal(plainError(error('Couldn’t reach us.', { status: 0 })), 'Couldn’t reach us.');
  assert.equal(plainError(error('P2002 on ChatRoom', { status: 500, code: 'x' })), TRY_AGAIN);
  assert.equal(plainError(error('Something went wrong.', { code: 'server_error' })), TRY_AGAIN);
  assert.equal(plainError(error('Unknown type search.', { code: 'unknown_type' })), TRY_AGAIN);
});
