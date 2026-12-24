// Signing in and joining forget admin mode. Some in-app browsers block storage,
// and that mustn't stop the redirect that follows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers/site.mjs';

const { resetAdminMode } = await load('components/AdminModeProvider.js');

test('admin mode is turned off, and blocked storage is no error', (t) => {
  t.after(() => delete globalThis.window);
  const values = { adminMode: 'true' };
  globalThis.window = { localStorage: { setItem: (key, value) => void (values[key] = value) } };
  resetAdminMode();
  assert.equal(values.adminMode, 'false');

  // Reading `window.localStorage` at all can throw.
  globalThis.window = {
    get localStorage() {
      throw new Error('SecurityError');
    }
  };
  assert.doesNotThrow(resetAdminMode);
});
